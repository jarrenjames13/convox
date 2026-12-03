import { Select, SelectItem } from "./ui/select";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowDownToLine,
  CheckCircle2,
  CircleHelp,
  Smartphone,
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import {
  apiUrl,
} from "../lib/api";
import {
  createMobileReleaseDraft,
  getMobileReleases,
  getMobileReleasesForManagement,
  getMobileUpdatePolicy,
  publishMobileRelease,
  updateMobileUpdatePolicy,
  verifyMobileRelease,
} from "../lib/mobile-releases-api";
import { useDemoSession } from "../lib/session-context";
import type {
  CreateMobileReleaseDraftDto,
  MobileChannel,
  MobileRelease,
  UpdateMobilePolicyDto,
  VerifyMobileReleaseDto,
} from "../types/mobile-releases";
import { Button } from "./ui/button";
import { Card } from "./ui/card";
import "./mobile-releases.css";

const CHANNELS: MobileChannel[] = ["production", "preview"];
const SHA256_PATTERN = /^[a-f\d]{64}$/i;
const PACKAGE_PATTERN = /^[A-Za-z][\w]*(?:\.[A-Za-z][\w]*)+$/;

type DraftForm = {
  channel: MobileChannel;
  version: string;
  buildNumber: string;
  releaseNotes: string;
  minimumOsVersion: string;
  packageName: string;
  sha256: string;
  sizeBytes: string;
  signingCertificateSha256: string;
  externalUrl: string;
};

const EMPTY_DRAFT: DraftForm = {
  channel: "production",
  version: "",
  buildNumber: "",
  releaseNotes: "",
  minimumOsVersion: "",
  packageName: "",
  sha256: "",
  sizeBytes: "",
  signingCertificateSha256: "",
  externalUrl: "",
};

type VerificationForm = {
  packageName: string;
  version: string;
  buildNumber: string;
  sha256: string;
  sizeBytes: string;
  signingCertificateSha256: string;
  externalAccessVerified: boolean;
};

function emptyVerification(): VerificationForm {
  return {
    packageName: "",
    version: "",
    buildNumber: "",
    sha256: "",
    sizeBytes: "",
    signingCertificateSha256: "",
    externalAccessVerified: false,
  };
}

function formatBytes(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "Size unavailable";
  const units = ["bytes", "KB", "MB", "GB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`;
}

function formatDate(value: string | null) {
  if (!value) return "Publication date unavailable";
  const date = new Date(value);
  return Number.isNaN(date.valueOf())
    ? "Publication date unavailable"
    : new Intl.DateTimeFormat(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(date);
}

function resolveDownloadHref(path: string) {
  if (/^https?:\/\//i.test(path)) return path;
  const apiBasePrefix = "/api/v1";
  return apiUrl(
    path.startsWith(`${apiBasePrefix}/`)
      ? path.slice(apiBasePrefix.length)
      : path,
  );
}

function isManuallyVerified(release: MobileRelease) {
  return release.verificationState === "VERIFIED_MANUAL";
}

function ReleaseCard({ release, preview }: { release: MobileRelease; preview: boolean }) {
  return (
    <article className="mobile-release-card">
      <div className="mobile-release-card__topline">
        <div>
          <p className="mobile-release-card__channel">
            Android · {release.channel}
          </p>
          <h3>Version {release.version}</h3>
        </div>
        <span className="mobile-release-card__build">Build {release.buildNumber}</span>
      </div>
      <p className="mobile-release-card__date">Released {formatDate(release.publishedAt)}</p>
      {release.releaseNotes && <p className="mobile-release-card__notes">{release.releaseNotes}</p>}
      <dl className="mobile-release-details">
        <div><dt>Package</dt><dd>{release.packageName}</dd></div>
        <div><dt>Minimum Android</dt><dd>{release.minimumOsVersion || "Not specified"}</dd></div>
        <div><dt>APK size</dt><dd>{formatBytes(release.sizeBytes)}</dd></div>
        <div><dt>SHA-256</dt><dd><code>{release.sha256}</code></dd></div>
        <div><dt>Signing certificate SHA-256</dt><dd><code>{release.signingCertificateSha256}</code></dd></div>
      </dl>
      {preview ? (
        <Button className="mobile-release-download" disabled>
          <ArrowDownToLine aria-hidden="true" size={16} />
          Download for Android
        </Button>
      ) : release.downloadPath ? (
        <a
          className="button button--default button--default-size mobile-release-download"
          href={resolveDownloadHref(release.downloadPath)}
          rel="noopener noreferrer"
          target="_blank"
        >
          <ArrowDownToLine aria-hidden="true" size={16} />
          Download for Android
        </a>
      ) : (
        <p className="mobile-release-warning" role="status">
          <AlertCircle aria-hidden="true" size={16} />
          This release has no available download destination.
        </p>
      )}
    </article>
  );
}

export function MobileReleasesPage() {
  const { user, isDemo, demoRoleControls } = useDemoSession();
  const isSuperAdmin = user?.role === "SUPER_ADMIN" && !isDemo;
  const queryClient = useQueryClient();
  const [channel, setChannel] = useState<MobileChannel>("production");
  const [draft, setDraft] = useState<DraftForm>(EMPTY_DRAFT);
  const [verificationForms, setVerificationForms] = useState<Record<string, VerificationForm>>({});
  const [publishReasons, setPublishReasons] = useState<Record<string, string>>({});
  const [minimumBuild, setMinimumBuild] = useState("");
  const [policyReason, setPolicyReason] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);

  const publishedQuery = useQuery({
    queryKey: ["mobile-releases", "published", channel],
    queryFn: () => getMobileReleases(channel),
    enabled: !isDemo,
  });
  const managementQuery = useQuery({
    queryKey: ["mobile-releases", "manage", channel],
    queryFn: () => getMobileReleasesForManagement(channel),
    enabled: isSuperAdmin,
  });
  const policyQuery = useQuery({
    queryKey: ["mobile-update-policy", channel],
    queryFn: () => getMobileUpdatePolicy(channel),
    enabled: !isDemo,
  });

  useEffect(() => {
    if (policyQuery.data) {
      setMinimumBuild(
        policyQuery.data.minimumSupportedBuild === null
          ? ""
          : String(policyQuery.data.minimumSupportedBuild),
      );
    }
  }, [policyQuery.data]);

  async function invalidateReleaseQueries(nextChannel = channel) {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["mobile-releases", "published", nextChannel] }),
      queryClient.invalidateQueries({ queryKey: ["mobile-releases", "manage", nextChannel] }),
      queryClient.invalidateQueries({ queryKey: ["mobile-update-policy", nextChannel] }),
    ]);
  }

  const createMutation = useMutation({
    mutationFn: (input: CreateMobileReleaseDraftDto) => createMobileReleaseDraft(input),
    onSuccess: async (release) => {
      setFeedback(`Draft for ${release.version} was created. It is not available to agents until it is manually verified and published.`);
      setDraft({ ...EMPTY_DRAFT, channel });
      await invalidateReleaseQueries(release.channel);
    },
    onError: (error) => setFeedback(error instanceof Error ? error.message : "The release draft could not be created."),
  });
  const verifyMutation = useMutation({
    mutationFn: ({ releaseId, input }: { releaseId: string; input: VerifyMobileReleaseDto }) =>
      verifyMobileRelease(releaseId, input),
    onSuccess: async (release) => {
      setFeedback(`Version ${release.version} is recorded as manually verified. The server does not inspect externally hosted APK bytes.`);
      await invalidateReleaseQueries(release.channel);
    },
    onError: (error) => setFeedback(error instanceof Error ? error.message : "The release could not be verified."),
  });
  const publishMutation = useMutation({
    mutationFn: ({ releaseId, reason }: { releaseId: string; reason: string }) =>
      publishMobileRelease(releaseId, { reason }),
    onSuccess: async (release) => {
      setFeedback(`Version ${release.version} was published.`);
      await invalidateReleaseQueries(release.channel);
    },
    onError: (error) => setFeedback(error instanceof Error ? error.message : "The release could not be published."),
  });
  const policyMutation = useMutation({
    mutationFn: (input: UpdateMobilePolicyDto) => updateMobileUpdatePolicy(input),
    onSuccess: async (_policy, input) => {
      setPolicyReason("");
      setFeedback(
        input.minimumSupportedBuild === null
          ? "The required-update minimum is disabled."
          : `Build ${input.minimumSupportedBuild} is now the required minimum for Android ${input.channel}.`,
      );
      await invalidateReleaseQueries(input.channel);
    },
    onError: (error) => setFeedback(error instanceof Error ? error.message : "The update policy could not be changed."),
  });

  function submitDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);
    const buildNumber = Number(draft.buildNumber);
    const sizeBytes = Number(draft.sizeBytes);
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(draft.externalUrl);
    } catch {
      setFeedback("Enter a valid HTTPS APK download URL.");
      return;
    }
    if (parsedUrl.protocol !== "https:") {
      setFeedback("The APK download URL must use HTTPS.");
      return;
    }
    if (!PACKAGE_PATTERN.test(draft.packageName.trim())) {
      setFeedback("Enter the Android package identifier from the signed APK.");
      return;
    }
    if (!SHA256_PATTERN.test(draft.sha256.trim()) || !SHA256_PATTERN.test(draft.signingCertificateSha256.trim())) {
      setFeedback("Enter a 64-character SHA-256 checksum and signing certificate fingerprint.");
      return;
    }
    if (!Number.isInteger(buildNumber) || buildNumber < 1 || !Number.isInteger(sizeBytes) || sizeBytes < 1) {
      setFeedback("Build number and APK size must be positive whole numbers.");
      return;
    }
    createMutation.mutate({
      platform: "android",
      channel: draft.channel,
      version: draft.version.trim(),
      buildNumber,
      releaseNotes: draft.releaseNotes.trim(),
      minimumOsVersion: draft.minimumOsVersion.trim() || undefined,
      packageName: draft.packageName.trim(),
      sha256: draft.sha256.trim().toLowerCase(),
      sizeBytes,
      signingCertificateSha256: draft.signingCertificateSha256.trim().toLowerCase(),
      externalUrl: parsedUrl.toString(),
    });
  }

  function submitVerification(event: FormEvent<HTMLFormElement>, release: MobileRelease) {
    event.preventDefault();
    const form = verificationForms[release.id] ?? emptyVerification();
    if (!form.externalAccessVerified) {
      setFeedback("Confirm that you checked the intended audience can access the download link.");
      return;
    }
    const buildNumber = Number(form.buildNumber);
    const sizeBytes = Number(form.sizeBytes);
    if (!Number.isInteger(buildNumber) || buildNumber < 1 || !Number.isInteger(sizeBytes) || sizeBytes < 1) {
      setFeedback("Enter the observed positive build number and APK size.");
      return;
    }
    if (!SHA256_PATTERN.test(form.sha256.trim()) || !SHA256_PATTERN.test(form.signingCertificateSha256.trim())) {
      setFeedback("Enter the observed 64-character APK SHA-256 and signing certificate fingerprint.");
      return;
    }
    verifyMutation.mutate({
      releaseId: release.id,
      input: {
        packageName: form.packageName.trim(),
        version: form.version.trim(),
        buildNumber,
        sha256: form.sha256.trim().toLowerCase(),
        sizeBytes,
        signingCertificateSha256: form.signingCertificateSha256.trim().toLowerCase(),
        externalAccessVerified: true,
      },
    });
  }

  function submitPolicy(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextMinimum = minimumBuild.trim() ? Number(minimumBuild) : null;
    if (nextMinimum !== null && (!Number.isInteger(nextMinimum) || nextMinimum < 1)) {
      setFeedback("Enter a positive whole build number, or leave the minimum blank to disable forced updates.");
      return;
    }
    const reason = policyReason.trim();
    if (reason.length < 8) {
      setFeedback("Give a reason of at least 8 characters for this update-policy change.");
      return;
    }
    policyMutation.mutate({
      platform: "android",
      channel,
      minimumSupportedBuild: nextMinimum,
      reason,
    });
  }

  function submitPublish(event: FormEvent<HTMLFormElement>, releaseId: string) {
    event.preventDefault();
    const reason = (publishReasons[releaseId] ?? "").trim();
    if (reason.length < 5) {
      setFeedback("Give a reason of at least 5 characters for publishing this release.");
      return;
    }
    publishMutation.mutate({ releaseId, reason });
  }

  const releases = publishedQuery.data ?? [];
  const managedReleases = managementQuery.data ?? [];
  const drafts = managedReleases.filter((release) => release.status === "DRAFT");
  const policy = policyQuery.data;

  return (
    <div className="route-screen mobile-releases-page">
      <header className="page-heading">
        <p className="eyebrow">Workspace</p>
        <h1>Mobile app</h1>
        <p className="page-description">
          Get the signed Android app, read release notes, and check which native build is supported for your channel.
        </p>
      </header>

      {isDemo ? (
        <p className="demo-action-notice" role="status">
          Preview mode. Sign in to view published mobile releases or manage an Android release.
        </p>
      ) : (
        <>
          <div className="mobile-release-toolbar">
            <label className="form-field" htmlFor="mobile-release-channel">
              <span>Distribution channel</span>
              <Select
                id="mobile-release-channel"
                onValueChange={(value) => setChannel(value as MobileChannel)}
                value={channel}
              >
                {CHANNELS.map((item) => <SelectItem key={item} value={item}>{item === "production" ? "Production" : "Preview"}</SelectItem>)}
              </Select>
            </label>
            <div className="mobile-release-toolbar__platform">
              <Smartphone aria-hidden="true" size={19} />
              Android
            </div>
          </div>

          {feedback && <p className="mobile-release-feedback" role="status">{feedback}</p>}

          <Card as="section" aria-labelledby="mobile-update-policy-title" className="mobile-update-policy-card">
            <div className="mobile-release-section-heading">
              <div className="mobile-release-icon"><Smartphone aria-hidden="true" size={18} /></div>
              <div>
                <p className="eyebrow">Native update policy</p>
                <h2 id="mobile-update-policy-title">{policy?.requiredUpdate ? "Required update enabled" : "No forced update"}</h2>
              </div>
            </div>
            {policyQuery.isPending ? (
              <p className="account-status-note" role="status">Checking the {channel} update policy…</p>
            ) : policyQuery.isError ? (
              <div className="mobile-release-error" role="alert">
                <AlertCircle aria-hidden="true" size={17} />
                <span>Update policy could not be checked. Existing app access must remain available until the next successful check.</span>
                <Button onClick={() => void policyQuery.refetch()} size="small" variant="outline">Retry</Button>
              </div>
            ) : (
              <div className="mobile-policy-summary">
                <p>
                  {policy?.minimumSupportedBuild
                    ? `Android builds below ${policy.minimumSupportedBuild} are blocked on the ${channel} channel.`
                    : `No Android build is currently blocked on the ${channel} channel.`}
                </p>
                {policy?.latestRelease && (
                  <span>Latest release: {policy.latestRelease.version} · build {policy.latestRelease.buildNumber}</span>
                )}
              </div>
            )}
          </Card>

          {isSuperAdmin && (
            <section className="mobile-release-admin" aria-labelledby="mobile-release-admin-title">
              <header className="mobile-release-admin__heading">
                <div>
                  <p className="eyebrow">Super Admin</p>
                  <h2 id="mobile-release-admin-title">Release management</h2>
                  <p className="page-description">
                    Drafts remain hidden from agents until you manually verify and publish them. Required-update settings apply only to the selected native channel.
                  </p>
                </div>
              </header>

              <Card as="section" aria-labelledby="mobile-release-draft-title" className="mobile-release-form-card">
                <div className="mobile-release-section-heading">
                  <div className="mobile-release-icon"><ArrowDownToLine aria-hidden="true" size={18} /></div>
                  <div>
                    <h3 id="mobile-release-draft-title">Create Android release draft</h3>
                    <p>Use the metadata from the signed EAS build and an HTTPS download link that is available to the intended audience.</p>
                  </div>
                </div>
                <form className="mobile-release-form" onSubmit={submitDraft}>
                  <div className="mobile-release-form-grid">
                    <label className="form-field" htmlFor="release-channel">
                      <span>Channel</span>
                      <Select id="release-channel" onValueChange={(value) => setDraft((state) => ({ ...state, channel: value as MobileChannel }))} value={draft.channel}>
                        {CHANNELS.map((item) => <SelectItem key={item} value={item}>{item === "production" ? "Production" : "Preview"}</SelectItem>)}
                      </Select>
                    </label>
                    <label className="form-field" htmlFor="release-version">
                      <span>Version</span>
                      <input id="release-version" maxLength={40} onChange={(event) => setDraft((state) => ({ ...state, version: event.target.value }))} placeholder="1.0.0" required value={draft.version} />
                    </label>
                    <label className="form-field" htmlFor="release-build-number">
                      <span>Build number</span>
                      <input id="release-build-number" min="1" onChange={(event) => setDraft((state) => ({ ...state, buildNumber: event.target.value }))} required type="number" value={draft.buildNumber} />
                    </label>
                    <label className="form-field" htmlFor="release-minimum-os">
                      <span>Minimum Android version <small>(optional)</small></span>
                      <input id="release-minimum-os" maxLength={32} onChange={(event) => setDraft((state) => ({ ...state, minimumOsVersion: event.target.value }))} placeholder="Android 8.0" value={draft.minimumOsVersion} />
                    </label>
                    <label className="form-field mobile-release-form-grid__wide" htmlFor="release-package-name">
                      <span>Android package name</span>
                      <input autoCapitalize="none" id="release-package-name" maxLength={180} onChange={(event) => setDraft((state) => ({ ...state, packageName: event.target.value }))} placeholder="com.example.convox" required value={draft.packageName} />
                    </label>
                    <label className="form-field mobile-release-form-grid__wide" htmlFor="release-external-url">
                      <span>HTTPS APK download URL</span>
                      <input autoCapitalize="none" autoCorrect="off" id="release-external-url" onChange={(event) => setDraft((state) => ({ ...state, externalUrl: event.target.value }))} placeholder="https://downloads.example.com/convox.apk" required type="url" value={draft.externalUrl} />
                    </label>
                    <label className="form-field" htmlFor="release-size">
                      <span>APK size in bytes</span>
                      <input id="release-size" min="1" onChange={(event) => setDraft((state) => ({ ...state, sizeBytes: event.target.value }))} required type="number" value={draft.sizeBytes} />
                    </label>
                    <label className="form-field" htmlFor="release-sha256">
                      <span>APK SHA-256</span>
                      <input autoCapitalize="none" autoCorrect="off" id="release-sha256" maxLength={64} minLength={64} onChange={(event) => setDraft((state) => ({ ...state, sha256: event.target.value }))} required value={draft.sha256} />
                    </label>
                    <label className="form-field mobile-release-form-grid__wide" htmlFor="release-signing-certificate">
                      <span>Signing certificate SHA-256</span>
                      <input autoCapitalize="none" autoCorrect="off" id="release-signing-certificate" maxLength={64} minLength={64} onChange={(event) => setDraft((state) => ({ ...state, signingCertificateSha256: event.target.value }))} required value={draft.signingCertificateSha256} />
                    </label>
                    <label className="form-field mobile-release-form-grid__wide" htmlFor="release-notes">
                      <span>Release notes</span>
                      <textarea id="release-notes" maxLength={4000} onChange={(event) => setDraft((state) => ({ ...state, releaseNotes: event.target.value }))} placeholder="What changed in this Android build?" rows={4} value={draft.releaseNotes} />
                    </label>
                  </div>
                  <p className="mobile-release-manual-note">
                    <CircleHelp aria-hidden="true" size={16} />
                    The server stores the draft metadata and external URL. A Super Admin must compare the downloaded APK with the signed build record before publication; this web form does not inspect APK bytes.
                  </p>
                  <Button disabled={createMutation.isPending} type="submit">
                    {createMutation.isPending ? "Creating draft…" : "Create draft"}
                  </Button>
                </form>
              </Card>

              <Card as="section" aria-labelledby="mobile-policy-editor-title" className="mobile-release-form-card">
                <div className="mobile-release-section-heading">
                  <div className="mobile-release-icon"><AlertCircle aria-hidden="true" size={18} /></div>
                  <div>
                    <h3 id="mobile-policy-editor-title">Required-update minimum</h3>
                    <p>Choose a published, verified build number or leave blank to turn the forced-update policy off.</p>
                  </div>
                </div>
                <form className="mobile-release-form" onSubmit={submitPolicy}>
                  <div className="mobile-release-policy-fields">
                    <label className="form-field" htmlFor="minimum-supported-build">
                      <span>Minimum supported build</span>
                      <input id="minimum-supported-build" min="1" onChange={(event) => setMinimumBuild(event.target.value)} placeholder="Leave blank to disable" type="number" value={minimumBuild} />
                    </label>
                    <label className="form-field" htmlFor="update-policy-reason">
                      <span>Reason for this change</span>
                      <input id="update-policy-reason" maxLength={500} minLength={8} onChange={(event) => setPolicyReason(event.target.value)} placeholder="For example: security fix in build 42" required value={policyReason} />
                    </label>
                  </div>
                  <p className="mobile-release-warning">
                    <AlertCircle aria-hidden="true" size={16} />
                    Users below the selected minimum will be blocked from the mobile app until they install an eligible build or this policy is disabled. The policy endpoint stays available before sign-in.
                  </p>
                  <Button disabled={policyMutation.isPending} type="submit">
                    {policyMutation.isPending ? "Saving policy…" : minimumBuild.trim() ? "Set minimum build" : "Disable forced update"}
                  </Button>
                </form>
              </Card>

              <section className="mobile-release-drafts" aria-labelledby="mobile-release-drafts-title">
                <div className="mobile-release-list-heading">
                  <div>
                    <h3 id="mobile-release-drafts-title">{channel === "production" ? "Production" : "Preview"} drafts</h3>
                    <p>Drafts are not included in public update policy or agent downloads.</p>
                  </div>
                  <Button onClick={() => void managementQuery.refetch()} size="small" variant="outline">Refresh</Button>
                </div>
                {managementQuery.isPending ? (
                  <p className="account-status-note" role="status">Loading release drafts…</p>
                ) : managementQuery.isError ? (
                  <div className="mobile-release-error" role="alert">
                    <AlertCircle aria-hidden="true" size={17} />
                    <span>Release drafts could not be loaded.</span>
                    <Button onClick={() => void managementQuery.refetch()} size="small" variant="outline">Retry</Button>
                  </div>
                ) : drafts.length === 0 ? (
                  <Card as="div" className="mobile-release-empty">No release drafts for this channel.</Card>
                ) : (
                  <div className="mobile-release-draft-list">
                    {drafts.map((release) => {
                      const observed = verificationForms[release.id] ?? emptyVerification();
                      const verified = isManuallyVerified(release);
                      return (
                        <Card as="article" className="mobile-release-draft" key={release.id}>
                          <div className="mobile-release-card__topline">
                            <div><p className="mobile-release-card__channel">{release.channel} draft</p><h4>Version {release.version} · build {release.buildNumber}</h4></div>
                            <span className={`mobile-release-state${verified ? " is-verified" : ""}`}>
                              {verified ? "Manually verified" : "Unverified"}
                            </span>
                          </div>
                          {release.externalUrl ? (
                            <a
                              className="mobile-release-external-link"
                              href={release.externalUrl}
                              rel="noopener noreferrer"
                              target="_blank"
                            >
                              Open APK download link
                            </a>
                          ) : (
                            <p className="mobile-release-warning" role="status">
                              The draft has no external APK link to check.
                            </p>
                          )}
                          {release.verificationMessage && <p className="mobile-release-warning">{release.verificationMessage}</p>}
                          {verified ? (
                            <div className="mobile-release-publish-row">
                              <p><CheckCircle2 aria-hidden="true" size={16} /> Manual comparison recorded. Review the release link before publishing.</p>
                              <form className="mobile-release-publish-form" onSubmit={(event) => submitPublish(event, release.id)}>
                                <label className="form-field" htmlFor={`release-publish-reason-${release.id}`}>
                                  <span>Reason for publishing</span>
                                  <input
                                    id={`release-publish-reason-${release.id}`}
                                    maxLength={500}
                                    minLength={5}
                                    onChange={(event) => setPublishReasons((state) => ({ ...state, [release.id]: event.target.value }))}
                                    placeholder="For example: approved production rollout"
                                    required
                                    value={publishReasons[release.id] ?? ""}
                                  />
                                </label>
                                <Button disabled={publishMutation.isPending || (publishReasons[release.id] ?? "").trim().length < 5} type="submit">
                                  {publishMutation.isPending ? "Publishing…" : "Publish release"}
                                </Button>
                              </form>
                            </div>
                          ) : (
                            <details className="mobile-release-verify">
                              <summary>Record manual APK comparison</summary>
                              <p className="mobile-release-manual-note">
                                This step records an administrator attestation. Open the HTTPS link, verify access for the intended audience, then compare the downloaded APK values with the signed build record. Convox does not cryptographically inspect this externally hosted file.
                              </p>
                              <form className="mobile-release-form" onSubmit={(event) => submitVerification(event, release)}>
                                <div className="mobile-release-form-grid">
                                  <label className="form-field" htmlFor={`verify-package-${release.id}`}><span>Observed package name</span><input id={`verify-package-${release.id}`} onChange={(event) => setVerificationForms((state) => ({ ...state, [release.id]: { ...observed, packageName: event.target.value } }))} required value={observed.packageName} /></label>
                                  <label className="form-field" htmlFor={`verify-version-${release.id}`}><span>Observed version</span><input id={`verify-version-${release.id}`} onChange={(event) => setVerificationForms((state) => ({ ...state, [release.id]: { ...observed, version: event.target.value } }))} required value={observed.version} /></label>
                                  <label className="form-field" htmlFor={`verify-build-${release.id}`}><span>Observed build number</span><input id={`verify-build-${release.id}`} min="1" onChange={(event) => setVerificationForms((state) => ({ ...state, [release.id]: { ...observed, buildNumber: event.target.value } }))} required type="number" value={observed.buildNumber} /></label>
                                  <label className="form-field" htmlFor={`verify-size-${release.id}`}><span>Observed APK size in bytes</span><input id={`verify-size-${release.id}`} min="1" onChange={(event) => setVerificationForms((state) => ({ ...state, [release.id]: { ...observed, sizeBytes: event.target.value } }))} required type="number" value={observed.sizeBytes} /></label>
                                  <label className="form-field mobile-release-form-grid__wide" htmlFor={`verify-sha-${release.id}`}><span>Observed APK SHA-256</span><input autoCapitalize="none" autoCorrect="off" id={`verify-sha-${release.id}`} maxLength={64} minLength={64} onChange={(event) => setVerificationForms((state) => ({ ...state, [release.id]: { ...observed, sha256: event.target.value } }))} required value={observed.sha256} /></label>
                                  <label className="form-field mobile-release-form-grid__wide" htmlFor={`verify-cert-${release.id}`}><span>Observed signing certificate SHA-256</span><input autoCapitalize="none" autoCorrect="off" id={`verify-cert-${release.id}`} maxLength={64} minLength={64} onChange={(event) => setVerificationForms((state) => ({ ...state, [release.id]: { ...observed, signingCertificateSha256: event.target.value } }))} required value={observed.signingCertificateSha256} /></label>
                                </div>
                                <label className="mobile-release-attestation" htmlFor={`verify-access-${release.id}`}>
                                  <input checked={observed.externalAccessVerified} id={`verify-access-${release.id}`} onChange={(event) => setVerificationForms((state) => ({ ...state, [release.id]: { ...observed, externalAccessVerified: event.target.checked } }))} type="checkbox" />
                                  <span>I confirmed the link opens for the intended audience and compared the downloaded APK metadata with the signed build record.</span>
                                </label>
                                <Button disabled={verifyMutation.isPending} type="submit">
                                  {verifyMutation.isPending ? "Recording check…" : "Record manual verification"}
                                </Button>
                              </form>
                            </details>
                          )}
                        </Card>
                      );
                    })}
                  </div>
                )}
              </section>
            </section>
          )}

          <section className="mobile-release-history" aria-labelledby="mobile-release-history-title">
            <div className="mobile-release-list-heading">
              <div>
                <p className="eyebrow">Published builds</p>
                <h2 id="mobile-release-history-title">Android releases</h2>
                <p>Only published releases appear here. Drafts and unverified builds are hidden.</p>
              </div>
              <Button onClick={() => void publishedQuery.refetch()} size="small" variant="outline">Refresh</Button>
            </div>
            {publishedQuery.isPending ? (
              <p className="account-status-note" role="status">Loading Android releases…</p>
            ) : publishedQuery.isError ? (
              <div className="mobile-release-error" role="alert">
                <AlertCircle aria-hidden="true" size={17} />
                <span>Android releases could not be loaded.</span>
                <Button onClick={() => void publishedQuery.refetch()} size="small" variant="outline">Retry</Button>
              </div>
            ) : releases.length === 0 ? (
              <Card as="div" className="mobile-release-empty">
                No Android releases are published for the {channel} channel yet.
              </Card>
            ) : (
              <div className="mobile-release-list">
                {releases.map((release) => <ReleaseCard key={release.id} preview={demoRoleControls} release={release} />)}
              </div>
            )}
          </section>

          <p className="mobile-ota-note">
            JavaScript-only OTA updates must match the installed Expo runtime. Changes to native code require a new signed Android build; an OTA update never changes the native build number or turns on a required-update policy.
          </p>
        </>
      )}
    </div>
  );
}
