import { GuardController } from "@bloxchain/sdk";
import { pub, chain, human, wallet, loadState } from "./lib.js";
const gc = new GuardController(pub, wallet(human()), loadState().account as `0x${string}`, chain);
await gc.cancelTimeLockExecution(19, { from: human().address, gas: 5_000_000n });
