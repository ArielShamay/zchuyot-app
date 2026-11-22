// Prints a fresh VAPID key pair to stdout. Nothing is written to disk: paste the lines into .env.local yourself.
import { generateVAPIDKeys } from "web-push";

const { publicKey, privateKey } = generateVAPIDKeys();
console.log("# Add these to .env.local (keep VAPID_PRIVATE_KEY secret; never commit it):");
console.log(`VAPID_PUBLIC_KEY=${publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${privateKey}`);
console.log("VAPID_SUBJECT=mailto:you@example.com   # a contact address you control");
console.log("");
console.log("# The browser needs the PUBLIC key too (subscribe call). Expose it through a server route/action; do not hard-code it.");
console.log("# Regenerating invalidates every existing push subscription.");
