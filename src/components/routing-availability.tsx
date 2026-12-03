import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { getMyRoutingAvailability, updateMyRoutingAvailability } from "../lib/api";
import { useSession } from "../lib/session-context";
import { Button } from "./ui/button";

export function RoutingAvailability() {
  const { user, isDemo } = useSession();
  const client = useQueryClient();
  const queryKey = ["agent-routing-availability", user?.id, isDemo];
  const availability = useQuery({ queryKey, queryFn: getMyRoutingAvailability });
  const save = useMutation({
    mutationFn: (available: boolean) => updateMyRoutingAvailability({
      presenceStatus: available ? "ONLINE" : "OFFLINE",
      acceptingConversations: available,
    }),
    onSuccess: (agent) => client.setQueryData(queryKey, agent),
    onError: () => {
      toast.error("Availability could not be saved. Try again.");
      void client.invalidateQueries({ queryKey });
    },
  });

  if (availability.isError && !availability.data) {
    return (
      <Button size="small" variant="outline" onClick={() => void availability.refetch()}>
        Retry availability
      </Button>
    );
  }

  const available = availability.data?.presenceStatus === "ONLINE" && availability.data.acceptingConversations;
  return (
    <Button
      aria-checked={available}
      aria-label="Available for conversations"
      aria-busy={availability.isPending || save.isPending}
      className="routing-availability"
      data-available={available}
      disabled={!availability.data || save.isPending || isDemo}
      onClick={() => save.mutate(!available)}
      role="switch"
      size="small"
      title={isDemo ? "Sample routing availability" : "Keep your Inbox connected to receive assignments"}
      variant="outline"
    >
      <span className="routing-availability-dot" aria-hidden="true" />
      {save.isPending ? "Saving…" : availability.isPending ? "Checking…" : available ? "Available" : "Unavailable"}
    </Button>
  );
}
