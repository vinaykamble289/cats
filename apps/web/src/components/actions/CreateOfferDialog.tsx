// STUB - to be implemented. Signature is fixed.
export interface CreateOfferDialogProps {
  open: boolean;
  onClose: () => void;
  applicationId: string;
  candidateName: string;
  /** Prefills designation, currency and salary range */
  jobId: string;
  /** Called with the created offer id */
  onDone?: (offerId: string) => void;
}
export function CreateOfferDialog(_props: CreateOfferDialogProps) {
  return null;
}
