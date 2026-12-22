import {
  appendTransactionMessageInstructions, createTransactionMessage, getBase64EncodedWireTransaction, isAddress, pipe,
  setTransactionMessageFeePayerSigner, setTransactionMessageLifetimeUsingBlockhash, signTransactionMessageWithSigners,
} from "@solana/kit";
import { getCreateAssociatedTokenInstructionAsync, getTransferCheckedInstruction } from "@solana-program/token";
import { creditsAccount, loadBalances, loadShop, usdcAccount } from "@/lib/chain";
import { TEST_MONEY_ON, getSponsor, serverRpc } from "@/lib/server/env";
import { withLimits } from "@/lib/server/limits";
import { failed, problem, readJson } from "@/lib/server/respond";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const GIFT = 2n; // test dollars per new account
const MAINNET_USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

/** Devnet only: gives a brand-new account a little play money, once. */
export async function POST(req: Request) {
  const sponsor = await getSponsor();
  if (!sponsor || !TEST_MONEY_ON) return problem({ message: "Test money is switched off right now." }, 503);
  const user = (await readJson(req))?.address;
  if (typeof user !== "string" || !isAddress(user) || user === sponsor.address) return problem({ message: "Bad request" });
  try {
    const shop = await loadShop(serverRpc);
    if (!shop || shop.usdcMint === MAINNET_USDC) return problem({ message: "Test money is switched off right now." }, 503);
    const amount = GIFT * 10n ** BigInt(shop.usdcDecimals);
    const signature = await withLimits(sponsor.address, user, await creditsAccount(user, shop.creditMint), async () => {
      const [mine, ours] = await Promise.all([loadBalances(serverRpc, shop, user), loadBalances(serverRpc, shop, sponsor.address)]);
      if (mine.hasUsdcAccount) return null;
      if (ours.usdc < amount) return undefined;
      const { value: blockhash } = await serverRpc.getLatestBlockhash({ commitment: "confirmed" }).send();
      // Plain "create" (not idempotent) fails if the account exists, so two racing requests can't both pay out.
      const instructions = [
        await getCreateAssociatedTokenInstructionAsync({ payer: sponsor, owner: user, mint: shop.usdcMint }),
        getTransferCheckedInstruction({
          source: await usdcAccount(sponsor.address, shop.usdcMint), mint: shop.usdcMint,
          destination: await usdcAccount(user, shop.usdcMint), authority: sponsor, amount, decimals: shop.usdcDecimals,
        }),
      ];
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
    });
    if (signature === null) return problem({ message: "You've already had your free test money." }, 409);
    if (signature === undefined) return problem({ message: "The test money pot is empty. Please tell the app's owner." }, 503);
    return Response.json({ signature });
  } catch (e) {
    return failed(e);
  }
}
