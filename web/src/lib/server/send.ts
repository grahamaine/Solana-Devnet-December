import "server-only";
import {
  type Instruction, type KeyPairSigner, appendTransactionMessageInstructions, createTransactionMessage, getBase64EncodedWireTransaction, pipe,
  setTransactionMessageFeePayerSigner, setTransactionMessageLifetimeUsingBlockhash, signTransactionMessageWithSigners,
} from "@solana/kit";
import { serverRpc } from "./env";

/** Sends the sponsor's own transaction. Preflight simulates first, so one that would fail costs nothing. */
export async function sendAsSponsor(sponsor: KeyPairSigner, instructions: Instruction[]) {
  const { value: blockhash } = await serverRpc.getLatestBlockhash({ commitment: "confirmed" }).send();
  const tx = await signTransactionMessageWithSigners(
    pipe(
      createTransactionMessage({ version: 0 }),
      (m) => setTransactionMessageFeePayerSigner(sponsor, m),
      (m) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
      (m) => appendTransactionMessageInstructions(instructions, m)
    )
  );
  return serverRpc
    .sendTransaction(getBase64EncodedWireTransaction(tx), { encoding: "base64", preflightCommitment: "confirmed" })
    .send();
}
