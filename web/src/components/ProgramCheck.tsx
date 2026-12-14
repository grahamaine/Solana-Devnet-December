"use client";
import { useEffect, useState } from "react";
import { useConnection } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import { explorerAddress } from "@/lib/config";

/** Warns when the program id the UI points at has no deployed program on this cluster. */
export function ProgramCheck({ programId, name }: { programId: PublicKey; name: string }) {
  const { connection } = useConnection();
  const [deployed, setDeployed] = useState<boolean | null>(null);

  useEffect(() => {
    connection
      .getAccountInfo(programId)
      .then((info) => setDeployed(!!info?.executable))
      .catch(() => setDeployed(null));
  }, [connection, programId]);

  const link = (
    <a href={explorerAddress(programId.toBase58())} target="_blank" rel="noreferrer">
      <code>{programId.toBase58()}</code>
    </a>
  );
  if (deployed === false)
    return (
      <p className="status error">
        The <strong>{name}</strong> program {link} is not deployed on devnet. Run{" "}
        <code>anchor deploy --provider.cluster devnet</code>, then put your program id in{" "}
        <code>web/.env.local</code> (see the README).
      </p>
    );
  return <p className="muted small">Program: {link}</p>;
}
