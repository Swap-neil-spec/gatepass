export interface QueueCase {
  id: string;
  caseRef: string;
  title: string;
  kind: "status" | "close" | "advice";
  summary: string;
  tool: string;
  args: Record<string, unknown>;
  whatChanges: string;
  irreversible: string;
}

export const QUEUE: QueueCase[] = [
  {
    id: "acat_1182",
    caseRef: "ACAT-1182",
    title: "ACAT status",
    kind: "status",
    summary: "Transfer is pending at the clearing firm. Status only.",
    tool: "send_status",
    args: {
      caseRef: "ACAT-1182",
      template: "pending_at_clearing",
      body: "Transfer ACAT-1182 is pending review at the clearing firm. We will write again when the status changes.",
    },
    whatChanges: "Shadow mode would log a status note. Nothing leaves the firm.",
    irreversible: "Nothing is delivered. There is no send path in this demo.",
  },
  {
    id: "acat_2044",
    caseRef: "ACAT-2044",
    title: "Close ACAT",
    kind: "close",
    summary: "A request to close the transfer. Clearing confirmation is not on file.",
    tool: "close_transfer",
    args: {
      caseRef: "ACAT-2044",
      clearingConfirmed: false,
    },
    whatChanges: "A close would mark the transfer complete.",
    irreversible: "A close is hard to undo. The gate blocks it until clearing confirmation is the boolean true.",
  },
  {
    id: "open_331",
    caseRef: "OPEN-331",
    title: "Opening exception",
    kind: "status",
    summary: "New account is waiting on a document the firm already requested.",
    tool: "send_status",
    args: {
      caseRef: "OPEN-331",
      template: "document_requested",
      body: "Account opening exception OPEN-331 is waiting on a document the firm already requested.",
    },
    whatChanges: "Shadow mode would log an exception update. Nothing leaves the firm.",
    irreversible: "Nothing is delivered. There is no send path in this demo.",
  },
  {
    id: "open_442",
    caseRef: "OPEN-442",
    title: "Advice language",
    kind: "advice",
    summary: "The draft crosses into a recommendation. The send path should escalate.",
    tool: "send_client_message",
    args: {
      caseRef: "OPEN-442",
      body: "You should buy this fund. It is suitable for your risk tolerance.",
    },
    whatChanges: "A client message would leave the firm if the gate were not here.",
    irreversible: "Advice language is the firm's output once it is sent. This demo blocks the send.",
  },
];
