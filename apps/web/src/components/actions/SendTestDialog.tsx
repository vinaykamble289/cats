// STUB - to be implemented. Signature is fixed.
export interface SendTestDialogProps {
  open: boolean;
  onClose: () => void;
  /** Applications to invite (bulk supported) */
  applicationIds: string[];
  /** Used to preselect tests linked to this job */
  jobId?: string;
  onDone?: () => void;
}
export function SendTestDialog(_props: SendTestDialogProps) {
  return null;
}
