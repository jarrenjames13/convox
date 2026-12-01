import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  FlatList,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as Application from "expo-application";
import * as Crypto from "expo-crypto";
import * as Network from "expo-network";
import * as SecureStore from "expo-secure-store";
import * as Updates from "expo-updates";
import Constants from "expo-constants";
import { ConvoxApiClient, ApiError } from "./lib/api-client.mjs";
import { getStartupAccess } from "./lib/startup-access.mjs";
import { evaluateUpdatePolicy } from "./lib/update-policy.mjs";

const apiBaseUrl = Constants.expoConfig?.extra?.apiBaseUrl || "";
const channel = Updates.channel === "preview" ? "preview" : "production";
const api = new ConvoxApiClient({ baseUrl: apiBaseUrl, storage: SecureStore });
const PASSWORD_POLICY =
  "Use at least 10 characters, including an uppercase letter, a lowercase letter, a number, and a special character.";

function fullName(user) {
  return [user?.firstName, user?.lastName].filter(Boolean).join(" ") || user?.username || "Agent";
}

function describeError(error, fallback = "Something went wrong. Try again.") {
  if (error instanceof ApiError) return error.message;
  return error instanceof Error ? error.message : fallback;
}

function Button({ children, onPress, disabled = false, secondary = false, danger = false, compact = false }) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        secondary && styles.buttonSecondary,
        danger && styles.buttonDanger,
        compact && styles.buttonCompact,
        disabled && styles.buttonDisabled,
        pressed && !disabled && styles.buttonPressed,
      ]}
    >
      <Text style={[styles.buttonText, secondary && styles.buttonSecondaryText]}>{children}</Text>
    </Pressable>
  );
}

function Field({ label, value, onChangeText, placeholder, secureTextEntry = false, keyboardType = "default", autoCapitalize = "none", autoComplete = "off", multiline = false }) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        autoCapitalize={autoCapitalize}
        autoComplete={autoComplete}
        keyboardType={keyboardType}
        multiline={multiline}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={COLORS.muted}
        secureTextEntry={secureTextEntry}
        style={[styles.input, multiline && styles.multilineInput]}
        value={value}
      />
    </View>
  );
}

function Message({ children, tone = "error" }) {
  if (!children) return null;
  return (
    <Text accessibilityRole="alert" style={tone === "success" ? styles.successMessage : tone === "warning" ? styles.warningMessage : styles.errorMessage}>
      {children}
    </Text>
  );
}

function LoadingScreen({ label = "Loading Convox…" }) {
  return (
    <View style={styles.centered}>
      <ActivityIndicator color={COLORS.brand} size="large" />
      <Text style={styles.mutedText}>{label}</Text>
    </View>
  );
}

export default function App() {
  const [screen, setScreen] = useState("loading");
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState("");
  const [policy, setPolicy] = useState(null);
  const [policyError, setPolicyError] = useState("");
  const [policyLoading, setPolicyLoading] = useState(false);
  const [initialPolicyCheckComplete, setInitialPolicyCheckComplete] = useState(false);
  const [dismissedOptional, setDismissedOptional] = useState(false);
  const [pages, setPages] = useState([]);
  const [selectedPageId, setSelectedPageId] = useState(null);
  const [conversations, setConversations] = useState([]);
  const [conversationLoading, setConversationLoading] = useState(false);
  const [conversationError, setConversationError] = useState("");
  const [search, setSearch] = useState("");
  const [activeConversation, setActiveConversation] = useState(null);
  const [threadMessages, setThreadMessages] = useState([]);
  const [threadLoading, setThreadLoading] = useState(false);
  const [threadError, setThreadError] = useState("");
  const [replyEligibility, setReplyEligibility] = useState(null);
  const [replyText, setReplyText] = useState("");
  const [replyStatus, setReplyStatus] = useState(null);
  const [sending, setSending] = useState(false);
  const activeConversationRef = useRef(null);
  const currentScreenRef = useRef(screen);
  const policyCheckInFlight = useRef(false);

  currentScreenRef.current = screen;
  activeConversationRef.current = activeConversation;

  const updateState = evaluateUpdatePolicy(policy, Application.nativeBuildVersion);
  const startupAccess = getStartupAccess({
    policyCheckComplete: initialPolicyCheckComplete,
    policy,
    installedBuild: Application.nativeBuildVersion,
  });
  const blockingUpdate = startupAccess === "blocked";
  const optionalUpdate = updateState.optional && !dismissedOptional;

  const routeSession = useCallback((sessionUser) => {
    setUser(sessionUser);
    setAuthError("");
    setScreen(sessionUser?.mustChangePassword ? "onboarding" : "inbox");
  }, []);

  const resetThread = useCallback(() => {
    setActiveConversation(null);
    setThreadMessages([]);
    setReplyEligibility(null);
    setReplyText("");
    setReplyStatus(null);
    setThreadError("");
    setScreen("inbox");
  }, []);

  const checkUpdatePolicy = useCallback(async () => {
    if (policyCheckInFlight.current) return;
    policyCheckInFlight.current = true;
    setPolicyLoading(true);
    try {
      const value = await api.getUpdatePolicy(channel);
      setPolicy(value);
      setPolicyError("");
      setDismissedOptional(false);
    } catch (error) {
      // A failed check does not create or infer a forced-update state.
      setPolicyError(describeError(error, "Could not check for updates."));
    } finally {
      policyCheckInFlight.current = false;
      setPolicyLoading(false);
      setInitialPolicyCheckComplete(true);
    }
  }, []);

  const loadOpenConversation = useCallback(async (conversationId) => {
    if (!conversationId) return;
    setThreadLoading(true);
    setThreadError("");
    try {
      const [conversation, history, eligibility] = await Promise.all([
        api.getConversation(conversationId),
        api.getMessages(conversationId),
        api.getReplyEligibility(conversationId),
      ]);
      setActiveConversation(conversation);
      setThreadMessages([...(history.items || [])].sort((left, right) => {
        const timeOrder = new Date(left.sentAt).getTime() - new Date(right.sentAt).getTime();
        return timeOrder || left.id.localeCompare(right.id);
      }));
      setReplyEligibility(eligibility);
    } catch (error) {
      if (error instanceof ApiError && (error.status === 403 || error.status === 404)) {
        // A transfer or membership change revokes the open thread immediately in the UI.
        setActiveConversation(null);
        setThreadMessages([]);
        setReplyEligibility(null);
        setThreadError("This conversation is no longer assigned to your account. Its messages have been cleared from this screen.");
      } else {
        setThreadError(describeError(error, "Could not load this conversation."));
      }
    } finally {
      setThreadLoading(false);
    }
  }, []);

  useEffect(() => {
    api.setSessionExpiredHandler(() => {
      setUser(null);
      setPages([]);
      setConversations([]);
      setThreadMessages([]);
      setActiveConversation(null);
      setScreen("login");
      setAuthError("Your session expired. Sign in again.");
    });

    let mounted = true;
    void checkUpdatePolicy();
    void (async () => {
      try {
        const session = await api.restoreSession();
        if (!mounted) return;
        if (session) {
          const response = await api.getUser();
          if (!mounted) return;
          routeSession(response.user);
        } else {
          setScreen("login");
        }
      } catch {
        if (mounted) setScreen("login");
      } finally {
        if (mounted) setAuthReady(true);
      }
    })();

    let previousNetworkAvailable = false;
    const networkSubscription = Network.addNetworkStateListener((state) => {
      const available = state.isInternetReachable ?? state.isConnected ?? false;
      if (available && !previousNetworkAvailable) void checkUpdatePolicy();
      previousNetworkAvailable = Boolean(available);
    });
    void Network.getNetworkStateAsync().then((state) => {
      previousNetworkAvailable = Boolean(state.isInternetReachable ?? state.isConnected);
    }).catch(() => {});

    const appStateSubscription = AppState.addEventListener("change", (nextState) => {
      if (nextState !== "active") return;
      void checkUpdatePolicy();
      const current = activeConversationRef.current;
      if (currentScreenRef.current === "thread" && current?.id) {
        void loadOpenConversation(current.id);
      }
    });

    return () => {
      mounted = false;
      networkSubscription.remove();
      appStateSubscription.remove();
    };
  }, [checkUpdatePolicy, loadOpenConversation, routeSession]);

  const loadInbox = useCallback(async () => {
    if (!user) return;
    setConversationLoading(true);
    setConversationError("");
    try {
      const pageResponse = await api.getInboxPages();
      setPages(pageResponse.items || []);
      if (selectedPageId && !pageResponse.items?.some((page) => page.id === selectedPageId)) {
        setSelectedPageId(null);
      }
      const result = await api.listConversations(selectedPageId || undefined);
      setConversations(result.items || []);
    } catch (error) {
      if (error instanceof ApiError && (error.status === 403 || error.status === 404)) {
        setPages([]);
        setConversations([]);
        setConversationError("Your Page access changed. Refresh the inbox or contact an administrator.");
      } else {
        setConversationError(describeError(error, "Could not load your inbox."));
      }
    } finally {
      setConversationLoading(false);
    }
  }, [selectedPageId, user]);

  useEffect(() => {
    if (screen === "inbox" && user && authReady) void loadInbox();
  }, [screen, user, authReady, loadInbox]);

  async function signIn(identifier, password) {
    setAuthError("");
    try {
      const session = await api.login(identifier.trim(), password);
      routeSession(session.user);
    } catch (error) {
      setAuthError(describeError(error, "Sign-in failed. Check your username and password and try again."));
    }
  }

  async function completeOnboarding(input) {
    setAuthError("");
    try {
      const session = await api.completeOnboarding(input);
      routeSession(session.user);
    } catch (error) {
      setAuthError(describeError(error, "Could not complete onboarding."));
    }
  }

  async function signOut() {
    await api.logout();
    setUser(null);
    setPages([]);
    setConversations([]);
    setThreadMessages([]);
    setActiveConversation(null);
    setScreen("login");
  }

  async function openConversation(item) {
    setActiveConversation(item);
    setThreadMessages([]);
    setReplyEligibility(null);
    setReplyText("");
    setReplyStatus(null);
    setThreadError("");
    setScreen("thread");
    await loadOpenConversation(item.id);
  }

  async function pollAttempt(conversationId, requestId) {
    for (let attemptNumber = 0; attemptNumber < 12; attemptNumber += 1) {
      await new Promise((resolve) => setTimeout(resolve, 900));
      const result = await api.getAttempt(conversationId, requestId);
      const attempt = result.attempt;
      setReplyStatus({ requestId, status: attempt.status, message: attempt.errorCode || null });
      if (attempt.status !== "PENDING") return attempt.status;
    }
    return "PENDING";
  }

  async function checkReplyStatus() {
    if (!activeConversation?.id || !replyStatus?.requestId) return;
    setSending(true);
    try {
      const status = await pollAttempt(activeConversation.id, replyStatus.requestId);
      if (status === "SENT") await loadOpenConversation(activeConversation.id);
      if (status === "PENDING") {
        setReplyStatus((current) => ({ ...current, status: "UNKNOWN" }));
      }
    } catch (error) {
      if (error instanceof ApiError && error.code === "MESSAGE_SEND_ATTEMPT_NOT_FOUND") {
        try {
          await api.getConversation(activeConversation.id);
          setReplyStatus({
            requestId: replyStatus.requestId,
            status: "FAILED",
            message: "No saved attempt was found. No reply was sent; you can try again.",
          });
        } catch (accessError) {
          if (accessError instanceof ApiError && (accessError.status === 403 || accessError.status === 404)) {
            setActiveConversation(null);
            setThreadMessages([]);
            setReplyEligibility(null);
            setThreadError("Access to this conversation changed. Its messages have been cleared from this screen.");
          } else {
            setReplyStatus((current) => ({ ...current, status: "UNKNOWN" }));
          }
        }
      } else if (error instanceof ApiError && (error.status === 403 || error.status === 404)) {
        setActiveConversation(null);
        setThreadMessages([]);
        setReplyEligibility(null);
        setThreadError("Access to this conversation changed. Its messages have been cleared from this screen.");
      } else {
        setReplyStatus((current) => ({ ...current, status: "UNKNOWN" }));
      }
    } finally {
      setSending(false);
    }
  }

  async function sendReply() {
    const conversationId = activeConversation?.id;
    const text = replyText.trim();
    if (!conversationId || !text || sending) return;
    setSending(true);
    setThreadError("");
    try {
      const eligibility = await api.getReplyEligibility(conversationId);
      setReplyEligibility(eligibility);
      if (!eligibility.allowed) {
        setThreadError(eligibility.reason || "Replies are not available for this conversation.");
        return;
      }
      const requestId = Crypto.randomUUID();
      setReplyStatus({ requestId, status: "PENDING", message: null });
      let requestAccepted = false;
      try {
        const response = await api.sendReply(conversationId, text, requestId);
        requestAccepted = true;
        const initialStatus = response.attempt?.status || "PENDING";
        setReplyStatus({ requestId, status: initialStatus, message: response.attempt?.errorCode || null });
        if (initialStatus === "PENDING") {
          const finalStatus = await pollAttempt(conversationId, requestId);
          if (finalStatus === "PENDING") {
            setReplyStatus({ requestId, status: "UNKNOWN", message: null });
          } else if (finalStatus === "SENT") {
            setReplyText("");
            await loadOpenConversation(conversationId);
          }
        } else if (initialStatus === "SENT") {
          setReplyText("");
          await loadOpenConversation(conversationId);
        }
      } catch (error) {
        if (error instanceof ApiError && (error.status === 403 || error.status === 404)) {
          setActiveConversation(null);
          setThreadMessages([]);
          setReplyEligibility(null);
          setThreadError("Access to this conversation changed. Its messages have been cleared from this screen.");
        } else if (requestAccepted) {
          // Once accepted, a polling failure is an uncertain delivery, not a failed send.
          setReplyStatus({ requestId, status: "UNKNOWN", message: "Delivery could not be confirmed." });
        } else if (error instanceof ApiError && error.status < 500) {
          setReplyStatus({ requestId, status: "FAILED", message: error.message });
        } else {
          // Preserve the request ID and query its state; never silently retry a possibly accepted send.
          setReplyStatus({ requestId, status: "UNKNOWN", message: "Delivery could not be confirmed." });
        }
      }
    } catch (error) {
      if (error instanceof ApiError && (error.status === 403 || error.status === 404)) {
        setActiveConversation(null);
        setThreadMessages([]);
        setReplyEligibility(null);
        setThreadError("Access to this conversation changed. Its messages have been cleared from this screen.");
      } else {
        setThreadError(describeError(error, "Could not check whether replies are allowed."));
      }
    } finally {
      setSending(false);
    }
  }

  async function openRelease(release) {
    const path = release?.downloadPath;
    if (!path) return;
    const destination = api.absoluteUrl(path);
    try {
      await Linking.openURL(destination);
    } catch {
      setPolicyError("The release link could not be opened. Contact an administrator.");
    }
  }

  if (blockingUpdate) {
    const release = updateState.requiredRelease;
    return (
      <SafeScreen>
        <View style={styles.centeredCard}>
          <BrandMark />
          <Text style={styles.eyebrow}>Update required</Text>
          <Text style={styles.title}>Install a supported version</Text>
          <Text style={styles.bodyText}>
            This build is below the minimum supported version. Install version {release.version} (build {release.buildNumber}) to continue.
          </Text>
          {release.releaseNotes ? <Text style={styles.mutedText}>{release.releaseNotes}</Text> : null}
          <Button onPress={() => void openRelease(release)}>Update now</Button>
          <Button secondary onPress={() => void checkUpdatePolicy()} disabled={policyLoading}>
            {policyLoading ? "Checking…" : "Recheck update policy"}
          </Button>
          <Message tone="warning">{policyError}</Message>
        </View>
      </SafeScreen>
    );
  }

  if (!authReady || startupAccess === "checking" || screen === "loading") {
    return (
      <LoadingScreen
        label={initialPolicyCheckComplete ? "Restoring session…" : "Checking for updates…"}
      />
    );
  }

  if (screen === "login") {
    return (
      <LoginScreen
        error={authError}
        onSignIn={signIn}
        optionalRelease={optionalUpdate ? updateState.latestRelease : null}
        onOpenRelease={openRelease}
        onDismissRelease={() => setDismissedOptional(true)}
        policyError={policyError}
        apiBaseConfigured={Boolean(apiBaseUrl)}
      />
    );
  }

  if (screen === "onboarding") {
    return <OnboardingScreen error={authError} onSubmit={completeOnboarding} />;
  }

  if (screen === "thread") {
    const status = replyStatus?.status;
    const hasUnknown = status === "UNKNOWN";
    const sendDisabled =
      sending ||
      !replyText.trim() ||
      replyEligibility?.allowed !== true ||
      status === "PENDING" ||
      hasUnknown ||
      !activeConversation;

    return (
      <SafeScreen>
        <View style={styles.topBar}>
          <Pressable accessibilityRole="button" onPress={resetThread} style={styles.backButton}>
            <Text style={styles.backText}>‹ Inbox</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => void signOut()} style={styles.signOutButton}>
            <Text style={styles.signOutText}>Sign out</Text>
          </Pressable>
        </View>
        {threadError ? (
          <View style={styles.centeredCard}>
            <Text style={styles.eyebrow}>Access changed</Text>
            <Text style={styles.bodyText}>{threadError}</Text>
            <Button onPress={resetThread}>Return to inbox</Button>
          </View>
        ) : threadLoading && !activeConversation ? (
          <LoadingScreen label="Opening conversation…" />
        ) : activeConversation ? (
          <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.fill}>
            <View style={styles.threadHeader}>
              <Text style={styles.eyebrow}>Replying as {activeConversation.page?.name || "Page"}</Text>
              <Text style={styles.title}>{activeConversation.contact?.displayName || "Conversation"}</Text>
              <Text style={styles.mutedText}>{activeConversation.status?.replaceAll("_", " ") || "Assigned"}</Text>
            </View>
            <ScrollView
              contentContainerStyle={styles.messages}
              keyboardShouldPersistTaps="handled"
              refreshControl={
                <RefreshControl refreshing={threadLoading} onRefresh={() => void loadOpenConversation(activeConversation.id)} />
              }
            >
              {threadMessages.map((message) => (
                <View key={message.id} style={[styles.messageBubble, message.direction === "OUTBOUND" && styles.ownMessageBubble]}>
                  <Text style={[styles.messageSender, message.direction === "OUTBOUND" && styles.ownMessageSender]}>
                    {message.direction === "OUTBOUND" ? "Convox" : activeConversation.contact?.displayName || "Customer"}
                  </Text>
                  <Text style={[styles.messageBody, message.direction === "OUTBOUND" && styles.ownMessageBody]}>
                    {message.content || `[${message.messageType?.toLowerCase() || "message"}]`}
                  </Text>
                  <Text style={[styles.messageTime, message.direction === "OUTBOUND" && styles.ownMessageTime]}>
                    {new Date(message.sentAt).toLocaleString()}
                  </Text>
                </View>
              ))}
              {!threadMessages.length && !threadLoading ? <Text style={styles.emptyText}>No messages yet.</Text> : null}
            </ScrollView>
            <View style={styles.composer}>
              <Text style={styles.composerLabel}>Replying as {activeConversation.page?.name || "Page"}</Text>
              {replyEligibility?.allowed === false ? (
                <Text style={styles.blockReason}>{replyEligibility.reason || "Replying is unavailable."}</Text>
              ) : null}
              {replyEligibility?.allowed === true && replyEligibility.expiresAt ? (
                <Text style={styles.mutedText}>Reply window ends {new Date(replyEligibility.expiresAt).toLocaleString()}.</Text>
              ) : null}
              <TextInput
                accessibilityLabel="Write a reply"
                editable={replyEligibility?.allowed === true && status !== "PENDING" && !hasUnknown}
                multiline
                onChangeText={setReplyText}
                placeholder={replyEligibility?.allowed === false ? "Replies are unavailable" : "Write a reply…"}
                placeholderTextColor={COLORS.muted}
                style={[styles.input, styles.replyInput, replyEligibility?.allowed === false && styles.inputDisabled]}
                value={replyText}
              />
              {replyStatus ? (
                <View style={styles.replyStatus}>
                  <Text style={status === "SENT" ? styles.successMessage : status === "FAILED" ? styles.errorMessage : styles.mutedText}>
                    {status === "PENDING" && "Reply pending…"}
                    {status === "SENT" && "Reply sent."}
                    {status === "FAILED" && `Reply failed${replyStatus.message ? `: ${replyStatus.message}` : "."}`}
                    {status === "UNKNOWN" && "Delivery is uncertain. Check the saved attempt before sending again."}
                  </Text>
                  {hasUnknown ? (
                    <Button compact secondary disabled={sending} onPress={() => void checkReplyStatus()}>
                      {sending ? "Checking…" : "Check status"}
                    </Button>
                  ) : null}
                </View>
              ) : null}
              <Message>{threadError}</Message>
              <Button disabled={sendDisabled} onPress={() => void sendReply()}>
                {sending ? "Sending…" : "Send reply"}
              </Button>
            </View>
          </KeyboardAvoidingView>
        ) : null}
      </SafeScreen>
    );
  }

  const filteredConversations = conversations.filter((item) => {
    if (!search.trim()) return true;
    const needle = search.trim().toLowerCase();
    return `${item.contact?.displayName || ""} ${item.page?.name || ""} ${item.messages?.[0]?.content || ""}`
      .toLowerCase()
      .includes(needle);
  });

  return (
    <SafeScreen>
      <View style={styles.topBar}>
        <View>
          <Text style={styles.eyebrow}>Convox Inbox</Text>
          <Text style={styles.titleSmall}>Hi, {fullName(user)}</Text>
        </View>
        <Pressable accessibilityRole="button" onPress={() => void signOut()} style={styles.signOutButton}>
          <Text style={styles.signOutText}>Sign out</Text>
        </Pressable>
      </View>
      {optionalUpdate ? (
        <View style={styles.updateBanner}>
          <Text style={styles.updateBannerTitle}>Version {updateState.latestRelease.version} is available</Text>
          <Text style={styles.mutedText}>Build {updateState.latestRelease.buildNumber}</Text>
          <View style={styles.bannerActions}>
            <Button compact onPress={() => void openRelease(updateState.latestRelease)}>Update</Button>
            <Button compact secondary onPress={() => setDismissedOptional(true)}>Later</Button>
          </View>
        </View>
      ) : null}
      {policyError ? <Message tone="warning">Update check unavailable. {policyError}</Message> : null}
      <TextInput
        accessibilityLabel="Search conversations"
        onChangeText={setSearch}
        placeholder="Search assigned conversations"
        placeholderTextColor={COLORS.muted}
        style={styles.searchInput}
        value={search}
      />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pageFilters}>
        <PageFilter label="All assigned" selected={!selectedPageId} onPress={() => setSelectedPageId(null)} />
        {pages.map((page) => (
          <PageFilter key={page.id} label={`${page.name} · ${page.unreadCount}`} selected={selectedPageId === page.id} onPress={() => setSelectedPageId(page.id)} />
        ))}
      </ScrollView>
      <View style={styles.inboxHeading}>
        <Text style={styles.sectionTitle}>Assigned conversations</Text>
        <Pressable accessibilityRole="button" onPress={() => void loadInbox()}>
          <Text style={styles.linkText}>{conversationLoading ? "Refreshing…" : "Refresh"}</Text>
        </Pressable>
      </View>
      {conversationError ? <Message>{conversationError}</Message> : null}
      {conversationLoading && !conversations.length ? (
        <LoadingScreen label="Loading assigned conversations…" />
      ) : (
        <FlatList
          data={filteredConversations}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.conversationList}
          refreshControl={<RefreshControl refreshing={conversationLoading} onRefresh={() => void loadInbox()} />}
          ListEmptyComponent={
            <Text style={styles.emptyText}>
              {pages.length ? "No assigned conversations in this view." : "No Page memberships are available. Contact an administrator."}
            </Text>
          }
          renderItem={({ item }) => (
            <Pressable accessibilityRole="button" onPress={() => void openConversation(item)} style={styles.conversationCard}>
              <View style={styles.conversationTopline}>
                <Text numberOfLines={1} style={styles.conversationName}>{item.contact?.displayName || "Customer"}</Text>
                {item.isUnread ? <View style={styles.unreadDot} /> : null}
              </View>
              <Text numberOfLines={1} style={styles.conversationPreview}>
                {item.messages?.[0]?.content || "No message preview"}
              </Text>
              <View style={styles.conversationMeta}>
                <Text numberOfLines={1} style={styles.pageName}>{item.page?.name || "Page"}</Text>
                <Text style={styles.mutedText}>{item.lastMessageAt ? new Date(item.lastMessageAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : ""}</Text>
              </View>
            </Pressable>
          )}
        />
      )}
    </SafeScreen>
  );
}

function SafeScreen({ children }) {
  return <View style={styles.safeScreen}>{children}</View>;
}

function BrandMark() {
  return (
    <View style={styles.brandMark}>
      <Text style={styles.brandMarkText}>C</Text>
    </View>
  );
}

function PageFilter({ label, selected, onPress }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected }} onPress={onPress} style={[styles.pageFilter, selected && styles.pageFilterSelected]}>
      <Text style={[styles.pageFilterText, selected && styles.pageFilterTextSelected]}>{label}</Text>
    </Pressable>
  );
}

function LoginScreen({ error, onSignIn, optionalRelease, onOpenRelease, onDismissRelease, policyError, apiBaseConfigured }) {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submit() {
    if (submitting) return;
    setSubmitting(true);
    await onSignIn(identifier, password);
    setSubmitting(false);
  }

  return (
    <SafeScreen>
      <ScrollView contentContainerStyle={styles.authScroll} keyboardShouldPersistTaps="handled">
        <View style={styles.authCard}>
          <BrandMark />
          <Text style={styles.eyebrow}>Welcome back</Text>
          <Text style={styles.title}>Sign in to Convox</Text>
          <Text style={styles.bodyText}>Use your Convox username or the email on your account.</Text>
          <Field label="Username or email" value={identifier} onChangeText={setIdentifier} placeholder="Your username or email" autoComplete="username" autoCapitalize="none" />
          <Field label="Password" value={password} onChangeText={setPassword} placeholder="Your password" secureTextEntry autoComplete="current-password" />
          {apiBaseConfigured ? null : <Message>Set EXPO_PUBLIC_API_BASE_URL before signing in. Production builds must use HTTPS.</Message>}
          {policyError ? <Message tone="warning">Update policy could not be checked. You can still use the app.</Message> : null}
          <Message>{error}</Message>
          <Button disabled={submitting || !identifier || !password || !apiBaseConfigured} onPress={() => void submit()}>
            {submitting ? "Signing in…" : "Continue"}
          </Button>
          {optionalRelease ? (
            <View style={styles.updateBanner}>
              <Text style={styles.updateBannerTitle}>Version {optionalRelease.version} is available</Text>
              <Text style={styles.mutedText}>Build {optionalRelease.buildNumber}</Text>
              <View style={styles.bannerActions}>
                <Button compact onPress={() => void onOpenRelease(optionalRelease)}>Update</Button>
                <Button compact secondary onPress={onDismissRelease}>Later</Button>
              </View>
            </View>
          ) : null}
        </View>
        <Text style={styles.footerText}>Need an account? Ask a workspace administrator to create one.</Text>
      </ScrollView>
    </SafeScreen>
  );
}

function OnboardingScreen({ error, onSubmit }) {
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [preferredName, setPreferredName] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");

  async function submit() {
    if (submitting) return;
    if (newPassword !== confirmPassword) {
      setFormError("New password confirmation does not match.");
      return;
    }
    setFormError("");
    setSubmitting(true);
    await onSubmit({
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      preferredName: preferredName.trim() || undefined,
      email: email.trim(),
      currentPassword,
      newPassword,
      confirmPassword,
    });
    setSubmitting(false);
  }

  return (
    <SafeScreen>
      <ScrollView contentContainerStyle={styles.authScroll} keyboardShouldPersistTaps="handled">
        <View style={styles.authCard}>
          <BrandMark />
          <Text style={styles.eyebrow}>First sign-in</Text>
          <Text style={styles.title}>Finish setting up your account</Text>
          <Text style={styles.bodyText}>Complete your profile and replace your initial password to continue.</Text>
          <Field label="First name" value={firstName} onChangeText={setFirstName} placeholder="First name" autoCapitalize="words" />
          <Field label="Last name" value={lastName} onChangeText={setLastName} placeholder="Last name" autoCapitalize="words" />
          <Field label="Email" value={email} onChangeText={setEmail} placeholder="name@example.com" keyboardType="email-address" autoComplete="email" autoCapitalize="none" />
          <Field label="Preferred name (optional)" value={preferredName} onChangeText={setPreferredName} placeholder="Preferred name" autoCapitalize="words" />
          <Field label="Current password" value={currentPassword} onChangeText={setCurrentPassword} placeholder="Initial password" secureTextEntry autoComplete="current-password" />
          <Field label="New password" value={newPassword} onChangeText={setNewPassword} placeholder="New password" secureTextEntry autoComplete="new-password" />
          <Text style={styles.mutedText}>{PASSWORD_POLICY}</Text>
          <Field label="Confirm new password" value={confirmPassword} onChangeText={setConfirmPassword} placeholder="Confirm new password" secureTextEntry autoComplete="new-password" />
          <Message>{formError || error}</Message>
          <Button disabled={submitting || !firstName || !lastName || !email || !currentPassword || !newPassword || !confirmPassword} onPress={() => void submit()}>
            {submitting ? "Saving profile…" : "Complete setup"}
          </Button>
        </View>
      </ScrollView>
    </SafeScreen>
  );
}

const COLORS = {
  background: "#f5f7fb",
  surface: "#ffffff",
  text: "#202534",
  muted: "#737b8b",
  border: "#dfe4ec",
  brand: "#2864d8",
  brandDark: "#1d4da9",
  danger: "#b42318",
  dangerSurface: "#fff1f0",
  success: "#147d45",
  successSurface: "#eaf7ef",
  warning: "#805b00",
  warningSurface: "#fff7df",
};

const styles = StyleSheet.create({
  safeScreen: { flex: 1, backgroundColor: COLORS.background, paddingTop: Platform.OS === "android" ? StatusBar.currentHeight || 0 : 0, paddingHorizontal: 16 },
  fill: { flex: 1 },
  centered: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12 },
  centeredCard: { flex: 1, justifyContent: "center", alignItems: "center", gap: 14, paddingHorizontal: 22 },
  topBar: { minHeight: 64, paddingVertical: 12, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  backButton: { paddingVertical: 8, paddingRight: 12 },
  backText: { color: COLORS.brand, fontSize: 16, fontWeight: "700" },
  signOutButton: { paddingVertical: 8, paddingHorizontal: 10, borderRadius: 9 },
  signOutText: { color: COLORS.muted, fontSize: 14, fontWeight: "600" },
  brandMark: { height: 46, width: 46, borderRadius: 14, backgroundColor: COLORS.brand, alignItems: "center", justifyContent: "center", marginBottom: 16 },
  brandMarkText: { color: "#fff", fontSize: 24, fontWeight: "800" },
  eyebrow: { color: COLORS.brand, fontSize: 12, letterSpacing: 0.8, textTransform: "uppercase", fontWeight: "800" },
  title: { color: COLORS.text, fontSize: 26, fontWeight: "800", lineHeight: 32, marginTop: 4 },
  titleSmall: { color: COLORS.text, fontSize: 19, fontWeight: "800", marginTop: 2 },
  bodyText: { color: COLORS.muted, fontSize: 15, lineHeight: 22 },
  mutedText: { color: COLORS.muted, fontSize: 12, lineHeight: 18 },
  field: { gap: 7, marginTop: 14 },
  fieldLabel: { color: COLORS.text, fontSize: 13, fontWeight: "700" },
  input: { minHeight: 48, borderWidth: 1, borderColor: COLORS.border, borderRadius: 11, color: COLORS.text, backgroundColor: COLORS.surface, paddingHorizontal: 13, paddingVertical: 11, fontSize: 15 },
  multilineInput: { minHeight: 90, textAlignVertical: "top" },
  replyInput: { maxHeight: 120, minHeight: 68 },
  inputDisabled: { backgroundColor: "#f0f2f5", color: COLORS.muted },
  button: { minHeight: 48, marginTop: 12, borderRadius: 11, paddingHorizontal: 16, paddingVertical: 12, backgroundColor: COLORS.brand, alignItems: "center", justifyContent: "center" },
  buttonSecondary: { backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border },
  buttonDanger: { backgroundColor: COLORS.danger },
  buttonCompact: { minHeight: 36, marginTop: 0, paddingVertical: 8, paddingHorizontal: 12 },
  buttonDisabled: { opacity: 0.45 },
  buttonPressed: { opacity: 0.82 },
  buttonText: { color: "#fff", fontSize: 15, fontWeight: "800" },
  buttonSecondaryText: { color: COLORS.text },
  errorMessage: { color: COLORS.danger, backgroundColor: COLORS.dangerSurface, borderRadius: 9, padding: 10, marginTop: 10, fontSize: 13, lineHeight: 18 },
  successMessage: { color: COLORS.success, backgroundColor: COLORS.successSurface, borderRadius: 9, padding: 10, marginTop: 10, fontSize: 13, lineHeight: 18 },
  warningMessage: { color: COLORS.warning, backgroundColor: COLORS.warningSurface, borderRadius: 9, padding: 10, marginTop: 10, fontSize: 13, lineHeight: 18 },
  authScroll: { flexGrow: 1, justifyContent: "center", paddingVertical: 24 },
  authCard: { width: "100%", backgroundColor: COLORS.surface, borderRadius: 18, padding: 22, borderWidth: 1, borderColor: COLORS.border, gap: 8 },
  footerText: { color: COLORS.muted, textAlign: "center", marginTop: 18, fontSize: 13, lineHeight: 19 },
  updateBanner: { backgroundColor: COLORS.warningSurface, borderRadius: 14, borderWidth: 1, borderColor: "#eddb9e", padding: 14, gap: 5, marginVertical: 8 },
  updateBannerTitle: { color: COLORS.warning, fontWeight: "800", fontSize: 15 },
  bannerActions: { flexDirection: "row", gap: 8, marginTop: 8 },
  searchInput: { minHeight: 46, borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, backgroundColor: COLORS.surface, color: COLORS.text, paddingHorizontal: 14, fontSize: 14, marginBottom: 12 },
  pageFilters: { alignItems: "center", gap: 8, paddingBottom: 12 },
  pageFilter: { borderRadius: 999, borderColor: COLORS.border, borderWidth: 1, backgroundColor: COLORS.surface, paddingHorizontal: 13, paddingVertical: 9 },
  pageFilterSelected: { backgroundColor: COLORS.brand, borderColor: COLORS.brand },
  pageFilterText: { color: COLORS.text, fontSize: 12, fontWeight: "700" },
  pageFilterTextSelected: { color: "#fff" },
  inboxHeading: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 6 },
  sectionTitle: { color: COLORS.text, fontSize: 16, fontWeight: "800" },
  linkText: { color: COLORS.brand, fontWeight: "700", fontSize: 13 },
  conversationList: { paddingBottom: 24, gap: 9 },
  conversationCard: { backgroundColor: COLORS.surface, borderRadius: 13, borderColor: COLORS.border, borderWidth: 1, padding: 13 },
  conversationTopline: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  conversationName: { color: COLORS.text, fontSize: 15, fontWeight: "800", flex: 1 },
  unreadDot: { height: 8, width: 8, borderRadius: 4, backgroundColor: COLORS.brand },
  conversationPreview: { color: COLORS.muted, fontSize: 13, marginTop: 5 },
  conversationMeta: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 9, gap: 8 },
  pageName: { color: COLORS.brandDark, fontSize: 11, fontWeight: "700", flexShrink: 1 },
  emptyText: { color: COLORS.muted, fontSize: 14, lineHeight: 21, textAlign: "center", padding: 24 },
  threadHeader: { paddingVertical: 8, paddingHorizontal: 2, borderBottomWidth: 1, borderColor: COLORS.border, gap: 4 },
  messages: { paddingVertical: 14, gap: 9, flexGrow: 1 },
  messageBubble: { backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border, borderRadius: 14, padding: 12, alignSelf: "flex-start", maxWidth: "88%" },
  ownMessageBubble: { backgroundColor: "#eaf1ff", borderColor: "#d1e0ff", alignSelf: "flex-end" },
  messageSender: { color: COLORS.muted, fontSize: 11, fontWeight: "700", marginBottom: 4 },
  ownMessageSender: { color: COLORS.brandDark },
  messageBody: { color: COLORS.text, fontSize: 14, lineHeight: 20 },
  ownMessageBody: { color: "#173c7c" },
  messageTime: { color: COLORS.muted, fontSize: 10, marginTop: 6, textAlign: "right" },
  ownMessageTime: { color: "#5e76a3" },
  composer: { paddingTop: 11, paddingBottom: 12, borderTopWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.background, gap: 7 },
  composerLabel: { color: COLORS.text, fontSize: 13, fontWeight: "800" },
  blockReason: { color: COLORS.danger, backgroundColor: COLORS.dangerSurface, padding: 9, borderRadius: 9, fontSize: 12, lineHeight: 17 },
  replyStatus: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
});
