/**
 * Program IDL in camelCase format in order to be used in JS/TS.
 *
 * Note that this is only a type helper and is not the actual IDL. The original
 * IDL can be found at `target/idl/pay_receivers.json`.
 */
export type PayReceivers = {
  "address": "7AGWqJLjiiML25geh5cXeYRnQ3U2kGKZb7PYHEXeDNE1",
  "metadata": {
    "name": "payReceivers",
    "version": "0.1.0",
    "spec": "0.1.0",
    "description": "A spender pays one or more receivers in SOL"
  },
  "instructions": [
    {
      "name": "pay",
      "docs": [
        "The spender pays each receiver (passed as remaining accounts)",
        "the matching amount in lamports."
      ],
      "discriminator": [
        119,
        18,
        216,
        65,
        192,
        117,
        122,
        220
      ],
      "accounts": [
        {
          "name": "spender",
          "writable": true,
          "signer": true
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "amounts",
          "type": {
            "vec": "u64"
          }
        }
      ]
    }
  ],
  "events": [
    {
      "name": "paid",
      "discriminator": [
        240,
        193,
        17,
        238,
        238,
        210,
        129,
        235
      ]
    }
  ],
  "errors": [
    {
      "code": 6000,
      "name": "noReceivers",
      "msg": "At least one receiver is required"
    },
    {
      "code": 6001,
      "name": "tooManyReceivers",
      "msg": "Too many receivers"
    },
    {
      "code": 6002,
      "name": "lengthMismatch",
      "msg": "Number of amounts must match number of receivers"
    },
    {
      "code": 6003,
      "name": "overflow",
      "msg": "Amount overflow"
    },
    {
      "code": 6004,
      "name": "insufficientFunds",
      "msg": "Spender does not have enough lamports"
    },
    {
      "code": 6005,
      "name": "zeroAmount",
      "msg": "Amounts must be greater than zero"
    },
    {
      "code": 6006,
      "name": "receiverNotWritable",
      "msg": "Receiver account must be writable"
    },
    {
      "code": 6007,
      "name": "selfPayment",
      "msg": "Spender cannot pay themselves"
    }
  ],
  "types": [
    {
      "name": "paid",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "spender",
            "type": "pubkey"
          },
          {
            "name": "receivers",
            "type": "u8"
          },
          {
            "name": "total",
            "type": "u64"
          }
        ]
      }
    }
  ]
};
