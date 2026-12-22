import type { Address, TransactionModifyingSigner } from "@solana/kit";

/** Both sign-in doors end here, so nothing after sign-in cares which one was used. */
export type Session = {
  kind: "wallet" | "email";
  label: string;
  address: Address;
  signer: TransactionModifyingSigner;
  signOut: () => Promise<void>;
  /** Email accounts only: lets the user take their key elsewhere. */
  exportKey?: () => Promise<void>;
};

export type EmailDoor = {
  ready: boolean;
  /** Signed in, account still being created. */
  settingUp: boolean;
  session: Session | null;
  sendCode: (email: string) => Promise<void>;
  enterCode: (code: string) => Promise<void>;
};
