"use client";
import { useEffect, useState } from "react";
import { useConnection } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import { explorerAddress } from "@/lib/config";
import { shortAddr } from "@/lib/format";

/** Shows the program id, and warns when nothing is deployed behind it on this cluster. */
export function ProgramCheck({ programId, name }: { programId: PublicKey; name: string }) {
  const { connection } = useConnection();
  const [deployed, setDeployed] = useState<boolean | null>(null);

  useEffect(() => {
    connection
      .getAccountInfo(programId)
      .then((info) => setDeployed(!!info?.executable))
      .catch(() => setDeployed(null));
  }, [connection, programId]);

  const id = programId.toBase58();
  const link = (
    <a
      href={explorerAddress(id)}
      target="_blank"
      rel="noreferrer"
      title={id}
      className="font-mono text-[#aab7c0] underline decoration-[#1c2b32] underline-offset-2 hover:text-[#14f1b2]"
    >
      {shortAddr(id)}
    </a>
  );
  if (deployed === false)
    return (
      <p className="status error rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-xs text-amber-300">
        The <strong>{name}</strong> program {link} is not deployed on devnet yet. Deploy it, then set your program id in{" "}
        <code>web/.env.local</code> (see the README).
      </p>
    );
  return (
    <p className="text-[11px] text-[#5f6e78]">
      Program <span className="text-[#7d8c96]">{name}</span> · {link}
      {deployed && <span className="ml-1 text-emerald-400">● live</span>}
    </p>
  );
}
