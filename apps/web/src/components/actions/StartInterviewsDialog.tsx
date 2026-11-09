// STUB - to be implemented. Signature is fixed.
export interface StartInterviewsDialogProps {
  open: boolean;
  onClose: () => void;
  /** Applications to start the interview series for (bulk supported) */
  applicationIds: string[];
  /** Used to show the job's interview plan */
  jobId?: string;
  onDone?: () => void;
}
export function StartInterviewsDialog(_props: StartInterviewsDialogProps) {
  return null;
}
