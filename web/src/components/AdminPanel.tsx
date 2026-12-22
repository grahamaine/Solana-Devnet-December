"use client";
import { useEffect, useState } from "react";
import { TOKEN_PROGRAM_ADDRESS } from "@solana-program/token";
import { getUpdateConfigInstructionAsync, getWithdrawInstructionAsync } from "@/generated/credits";
import { configPda, loadTokenAmount, usdcAccount } from "@/lib/chain";
import { CREDITS_PROGRAM_ID } from "@/lib/config";
import { formatUnits, parseUnits } from "@/lib/format";
import { useData } from "@/state/data";
import { useSession } from "@/state/session";
import { useMove } from "@/state/useMove";
import { MoveStatus } from "./MoveStatus";
import { AmountInput, Card, Stat, cls } from "./ui";

/** Price, pause and withdraw. Shown only to the admin wallet; the program itself enforces it. */
export function AdminPanel() {
  const { session } = useSession();
  const { rpc, shop, version } = useData();
  const [treasury, setTreasury] = useState(0n);
  const [price, setPrice] = useState("");
  const [amount, setAmount] = useState("");
  const move = useMove();
  const account = shop?.treasury;
  useEffect(() => { if (rpc && account) loadTokenAmount(rpc, account).then(setTreasury).catch(console.warn); }, [rpc, account, version]);
  if (!shop || !session || session.address !== shop.admin) return null;

  const at = { programAddress: CREDITS_PROGRAM_ID };
  const own = { sponsored: false }; // admin actions are never sponsored
  const update = (creditsPerUsdc: bigint | null, paused: boolean | null) =>
    move.run(async (_p, admin) => getUpdateConfigInstructionAsync({ admin, config: await configPda(), creditsPerUsdc, paused }, at), own);
  const units = parseUnits(amount, shop.usdcDecimals);
  return (
    <Card title="Admin">
      <div className="grid grid-cols-3 gap-2">
        <Stat label="Treasury">{formatUnits(treasury, shop.usdcDecimals)}</Stat>
        <Stat label="USDC in">{formatUnits(shop.totalUsdcReceived, shop.usdcDecimals)}</Stat>
        <Stat label="Minted">{formatUnits(shop.totalCreditsMinted, shop.creditDecimals)}</Stat>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <AmountInput value={price} onChange={setPrice} unit="/USDC" width="w-16" placeholder={shop.creditsPerUsdc.toString()} />
        <button className={cls.secondary} disabled={move.busy || !/^[1-9]\d{0,6}$/.test(price)} onClick={() => update(BigInt(price), null)}>Set price</button>
        <button className={cls.secondary} disabled={move.busy} onClick={() => update(null, !shop.paused)}>{shop.paused ? "Resume sales" : "Pause sales"}</button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <AmountInput value={amount} onChange={setAmount} unit="USDC" width="w-16" placeholder="0" />
        <button className={cls.secondary} disabled={move.busy || !units || units > treasury} onClick={() =>
          move.run(async (_p, admin) => getWithdrawInstructionAsync({
            admin, config: await configPda(), usdcMint: shop.usdcMint, treasury: shop.treasury,
            adminUsdc: await usdcAccount(admin.address, shop.usdcMint), usdcTokenProgram: TOKEN_PROGRAM_ADDRESS, amount: units!,
          }, at), own)}>Withdraw to my wallet</button>
      </div>
      <MoveStatus state={move.state} done="Done." />
    </Card>
  );
}
