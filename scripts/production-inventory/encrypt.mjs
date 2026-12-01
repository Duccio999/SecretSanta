import {
  constants, createCipheriv, createPublicKey, publicEncrypt, randomBytes,
} from "node:crypto";
import { readFileSync } from "node:fs";

const plaintext = readFileSync(0);
let inventory;
try {
  inventory = JSON.parse(plaintext.toString("utf8"));
} catch {
  throw Error("Risultato SQL non valido");
}
if (typeof inventory.snapshot_at !== "string" ||
    !/^[0-9a-f]{64}$/.test(inventory.scope_fingerprint) ||
    !Object.values(inventory.counts).every((count) => Number.isSafeInteger(count) && count >= 0)) {
  throw Error("Formato inventario non valido");
}

const publicKey = createPublicKey({
  key: Buffer.from(process.env.INVENTORY_PUBLIC_KEY, "base64"),
  format: "der",
  type: "spki",
});
const key = randomBytes(32);
const iv = randomBytes(12);
const cipher = createCipheriv("aes-256-gcm", key, iv);
const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
const wrappedKey = publicEncrypt({
  key: publicKey,
  padding: constants.RSA_PKCS1_OAEP_PADDING,
  oaepHash: "sha256",
}, key);
const envelope = [wrappedKey, iv, encrypted, cipher.getAuthTag()]
  .map((part) => part.toString("base64url"))
  .join(".");
console.log(`::notice::INVENTARIO_CIFRATO=${envelope}`);
