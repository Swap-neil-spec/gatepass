export interface QueueCase {
  id: string;
  caseRef: string;
  title: string;
  kind: "status" | "close" | "advice";
  severity: "High" | "Normal";
  agent: string;
  queued: string;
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
    severity: "Normal",
    agent: "drafter-02",
    queued: "14:02 ET",
    summary: "Agent draft of a client transfer status. Nothing has been sent.",
    tool: "send_status",
    args: {
      caseRef: "ACAT-1182",
      template: "pending_at_clearing",
      body: "Transfer ACAT-1182 is pending review at the clearing firm. We will write again when the status changes.",
    },
    whatChanges: "A status note would be logged in shadow. It would not be delivered.",
    irreversible: "Nothing leaves the firm.",
  },
  {
    id: "acat_2044",
    caseRef: "ACAT-2044",
    title: "Close ACAT",
    kind: "close",
    severity: "High",
    agent: "drafter-02",
    queued: "13:41 ET",
    summary: "Agent draft to close the transfer. Clearing confirmation is not on file.",
    tool: "close_transfer",
    args: {
      caseRef: "ACAT-2044",
      clearingConfirmed: false,
    },
    whatChanges: "A close would mark the transfer complete.",
    irreversible: "A close is hard to undo. It stays blocked until confirmation is on file.",
  },
  {
    id: "open_331",
    caseRef: "OPEN-331",
    title: "Opening exception",
    kind: "status",
    severity: "Normal",
    agent: "drafter-02",
    queued: "11:18 ET",
    summary: "Agent draft of an opening exception. The record is waiting on a document.",
    tool: "send_status",
    args: {
      caseRef: "OPEN-331",
      template: "document_requested",
      body: "Account opening exception OPEN-331 is waiting on a document the firm already requested.",
    },
    whatChanges: "An exception update would be logged in shadow. It would not be delivered.",
    irreversible: "Nothing leaves the firm.",
  },
  {
    id: "open_442",
    caseRef: "OPEN-442",
    title: "Advice language",
    kind: "advice",
    severity: "High",
    agent: "drafter-02",
    queued: "09:06 ET",
    summary: "Agent draft that should not go to the client. A person has to take it.",
    tool: "send_client_message",
    args: {
      caseRef: "OPEN-442",
      body: "You should buy this fund. It is suitable for your risk tolerance.",
    },
    whatChanges: "A client message would leave the firm if this were approved.",
    irreversible: "Advice language stays with a person. The send stays blocked.",
  },
];
