# GPG

GnuPG stores keys in `~/.gnupg`, not in a project directory. `GNUPGHOME` points at a different keyring if set.

PGP (OpenPGP) is the message and key format. RSA is one algorithm that format can use. Generating a key with `gpg` creates an OpenPGP key: an asymmetric pair plus a name, email, and signatures so other tools can use it. A raw RSA key from OpenSSL has no agreed file format.

Encryption is asymmetric. The sender encrypts with the public key. Only the matching private key decrypts. In practice PGP encrypts the file with a one-off symmetric key, then encrypts that symmetric key with the public key.

The fingerprint is a 40-character hash of the public key, shown in groups of four. It is not secret. Send the public key file one way and the fingerprint another way (or read it out on a call) so the recipient can spot a swapped key.

`gpg --decrypt` does not try every key. The encrypted message names the recipient key id. GnuPG finds that private key and asks for its passphrase. It only tries keys in turn when the message hides the recipient. If none match, the result is `No secret key`.

GnuPG comes from the Homebrew `gnupg` formula in dotfiles.

## Own key

Created 2023-10-11. No expiry. Do not delete it: anything already encrypted to it becomes unreadable, and Git signing uses an SSH key, not this one.

- uid: Cameron Russell <REDACTED-EMAIL>
- fingerprint: `815D 23D4 9F85 C6AA DB90 1D19 0D12 B2F0 E40E F557`
- short id: `0D12B2F0E40EF557`
- signing: Ed25519 `[SC]`
- encryption: Curve25519 subkey `[E]`, fingerprint `406D D4CF 0DF3 B7E5 C035 9368 968E 9EB8 B7CD D242`

`[ultimate]` means this machine holds the private key and GnuPG treats it as fully trusted. It is not a strength rating.

## Generate a key

```shell
gpg --quick-gen-key "Cameron Russell <you@example.com>" default default 1y
```

`default default` is Ed25519 plus Curve25519. GnuPG asks for a passphrase. That passphrase only protects the private key on disk. The command prints a revocation certificate path. Keep that file.

For RSA 4096 instead, use `gpg --full-generate-key`.

## List keys

```shell
gpg --list-keys --fingerprint
gpg --list-secret-keys --fingerprint
```

Expired keys show `[expired: YYYY-MM-DD]`.

## Export the public key to send

```shell
gpg --armor --export 815D23D49F85C6AADB901D190D12B2F0E40EF557 > public-key.asc
```

Send `public-key.asc` and the fingerprint. The recipient imports it, checks the fingerprint, then encrypts:

```shell
gpg --import public-key.asc
gpg --armor --encrypt --recipient 815D23D49F85C6AADB901D190D12B2F0E40EF557 secret.txt
```

They send back `secret.txt.asc`. Decrypt with:

```shell
gpg --decrypt secret.txt.asc
```

## Import a public key

```shell
gpg --import 70B042AC6B4D834E9918B8065F9CCBC9E37CC44B.asc
```

## Export a private key

Only for a backup. Anyone with this file and the passphrase can decrypt.

```shell
gpg --list-secret-keys --keyid-format=long
gpg --output private_key_output.pgp --armor --export-secret-keys 0D12B2F0E40EF557
```

## Encrypt to several people and sign

```shell
gpg --output output.csv.gpg --encrypt --sign --default-key REDACTED-EMAIL \
--recipient REDACTED-EMAIL \
--recipient REDACTED-EMAIL \
--recipient REDACTED-EMAIL \
--recipient REDACTED-EMAIL \
--recipient REDACTED-EMAIL \
output.csv
```

## Decrypt to a file

```shell
gpg --output output.csv --decrypt input.csv.gpg
```

## Delete expired public keys

GnuPG does not remove them automatically. Delete by fingerprint. This removes public keys only.

```shell
gpg --batch --yes --delete-keys <fingerprint>
```

Deleting your own key removes the ability to read old messages. Back up the secret key first, then:

```shell
gpg --delete-secret-and-public-key <fingerprint>
```

To keep your own key and move the expiry instead:

```shell
gpg --edit-key <fingerprint>
```

At the `gpg>` prompt: `expire`, then `save`. Recipients must re-import the public key to see the new expiry.
