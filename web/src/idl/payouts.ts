/**
 * Program IDL in camelCase format in order to be used in JS/TS.
 *
 * Note that this is only a type helper and is not the actual IDL. The original
 * IDL can be found at `target/idl/payouts.json`.
 */
export type Payouts = {
  "address": "GQSHmW7rAxa5YSydyEUSsupmL8pQTV4nSFZJQ4KLQFZR",
  "metadata": {
    "name": "payouts",
    "version": "0.1.0",
    "spec": "0.1.0",
    "description": "Spender pays one or more receivers: System Program CPI + PDA vault"
  },
  "instructions": [
    {
      "name": "closeVault",
      "docs": [
        "Owner closes the vault; everything left (rent included) goes back to",
        "the owner."
      ],
      "discriminator": [
        141,
        103,
        17,
        126,
        72,
        75,
        29,
        29
      ],
      "accounts": [
        {
          "name": "owner",
          "writable": true,
          "signer": true,
          "relations": [
            "vault"
          ]
        },
        {
          "name": "vault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "owner"
              }
            ]
          }
        }
      ],
      "args": []
    },
    {
      "name": "deposit",
      "docs": [
        "Anyone can top up a vault (System Program CPI into the PDA)."
      ],
      "discriminator": [
        242,
        35,
        198,
        137,
        82,
        225,
        242,
        182
      ],
      "accounts": [
        {
          "name": "depositor",
          "writable": true,
          "signer": true
        },
        {
          "name": "vault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "vault.owner",
                "account": "vault"
              }
            ]
          }
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "amount",
          "type": "u64"
        }
      ]
    },
    {
      "name": "openVault",
      "docs": [
        "Create the owner's vault PDA. One vault per owner."
      ],
      "discriminator": [
        181,
        248,
        228,
        67,
        6,
        175,
        37,
        167
      ],
      "accounts": [
        {
          "name": "owner",
          "writable": true,
          "signer": true
        },
        {
          "name": "vault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "owner"
              }
            ]
          }
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": []
    },
    {
      "name": "payReceivers",
      "docs": [
        "Spender pays each receiver in `remaining_accounts` the matching entry",
        "of `amounts` (lamports), straight from the spender's wallet."
      ],
      "discriminator": [
        198,
        84,
        224,
        84,
        92,
        35,
        161,
        15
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
    },
    {
      "name": "payout",
      "docs": [
        "Owner pays receivers out of the vault. Only the vault's owner can sign",
        "this (`has_one = owner` plus the PDA seeds); anyone else is rejected."
      ],
      "discriminator": [
        149,
        140,
        194,
        236,
        174,
        189,
        6,
        239
      ],
      "accounts": [
        {
          "name": "owner",
          "signer": true,
          "relations": [
            "vault"
          ]
        },
        {
          "name": "vault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "owner"
              }
            ]
          }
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
  "accounts": [
    {
      "name": "vault",
      "discriminator": [
        211,
        8,
        232,
        43,
        2,
        152,
        117,
        119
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
      "name": "insufficientFunds",
      "msg": "Not enough lamports to cover every payment"
    },
    {
      "code": 6001,
      "name": "noReceivers",
      "msg": "Pass at least one receiver"
    },
    {
      "code": 6002,
      "name": "tooManyReceivers",
      "msg": "Too many receivers for one instruction"
    },
    {
      "code": 6003,
      "name": "receiverCountMismatch",
      "msg": "Number of receivers does not match number of amounts"
    },
    {
      "code": 6004,
      "name": "zeroAmount",
      "msg": "Every amount must be greater than zero"
    },
    {
      "code": 6005,
      "name": "receiverNotWritable",
      "msg": "Receiver accounts must be writable"
    },
    {
      "code": 6006,
      "name": "notVaultOwner",
      "msg": "Only the vault owner can do this"
    },
    {
      "code": 6007,
      "name": "overflow",
      "msg": "Arithmetic overflow"
    }
  ],
  "types": [
    {
      "name": "paid",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "from",
            "type": "pubkey"
          },
          {
            "name": "receivers",
            "type": "u8"
          },
          {
            "name": "total",
            "type": "u64"
          },
          {
            "name": "fromVault",
            "type": "bool"
          }
        ]
      }
    },
    {
      "name": "vault",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "bump",
            "type": "u8"
          },
          {
            "name": "totalDeposited",
            "type": "u64"
          },
          {
            "name": "totalPaidOut",
            "type": "u64"
          }
        ]
      }
    }
  ]
};
