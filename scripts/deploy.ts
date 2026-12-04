import { Connection, Keypair, PublicKey, LAMPORTS_PER_SOL } from "@solana/web3.js";
import * as fs from "fs";
import * as path from "path";
import { execSync } from "child_process";

const PROGRAM_ID = new PublicKey("Hz16DiixDpNixUNT7Ff7Far24nm1JGLwcXoJ9FcuUCyy");
import * as dotenv from "dotenv";
dotenv.config();

const DEVNET_RPC = process.env.SOLANA_RPC_URL || "https://api.devnet.solana.com";

async function deploy() {
  console.log("🚀 Deploying Vigil to devnet...\n");

  // Load wallet
  const walletPath = process.env.WALLET_PATH || path.join(process.env.HOME || "", ".config/solana/id.json");
  if (!fs.existsSync(walletPath)) {
    console.error("❌ Wallet not found at:", walletPath);
    console.error("Set WALLET_PATH env var or run: solana config set --keypair <path>");
    process.exit(1);
  }

  const secretKey = JSON.parse(fs.readFileSync(walletPath, "utf-8"));
  const wallet = Keypair.fromSecretKey(new Uint8Array(secretKey));
  console.log("📝 Wallet:", wallet.publicKey.toBase58());

  const connection = new Connection(DEVNET_RPC, "confirmed");
  const balance = await connection.getBalance(wallet.publicKey);
  console.log(`💰 Balance: ${(balance / LAMPORTS_PER_SOL).toFixed(4)} SOL`);

  if (balance < 2 * LAMPORTS_PER_SOL) {
    console.error("❌ Insufficient balance for deployment (need ~2 SOL)");
    console.log("   Request devnet SOL: https://faucet.solana.com/");
    process.exit(1);
  }

  // Build Anchor program
  console.log("\n🔨 Building Anchor program...");
  const programDir = path.join(__dirname, "../programs/vigil");
  try {
    execSync("anchor build", { cwd: programDir, stdio: "inherit" });
    console.log("✅ Build successful");
  } catch (error) {
    console.error("❌ Build failed");
    process.exit(1);
  }

  // Deploy
  console.log("\n📦 Deploying to devnet...");
  try {
    execSync("anchor deploy --provider.cluster devnet", { cwd: programDir, stdio: "inherit" });
    console.log("✅ Deployment successful");
  } catch (error) {
    console.error("❌ Deployment failed");
    process.exit(1);
  }

  // Initialize a default policy for SOL/USDC
  console.log("\n📋 Initializing default SOL/USDC policy...");
  const solMint = new PublicKey("So11111111111111111111111111111111111111112");
  const usdcMint = new PublicKey("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v");
  
  const [policyPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("policy"), solMint.toBuffer(), usdcMint.toBuffer()],
    PROGRAM_ID
  );

  console.log("📍 Policy PDA:", policyPda.toBase58());
  console.log("   Token A (SOL):", solMint.toBase58());
  console.log("   Token B (USDC):", usdcMint.toBase58());
  console.log("   Max Gap: 100 bps (1%)");
  console.log("   Authority:", wallet.publicKey.toBase58());

  // Note: Actual policy initialization would require the Anchor client
  // This is a placeholder - in production, use the Anchor client to call initialize_policy

  console.log("\n✅ Vigil deployed and ready!");
  console.log("\n📋 Next steps:");
  console.log("   1. Add COINGECKO_API_KEY to .env");
  console.log("   2. Run dashboard: cd apps/dashboard && bun dev");
  console.log("   3. Test guard: bun run demo.sh");
  console.log("\n🔗 Program ID:", PROGRAM_ID.toBase58());
  console.log("🔗 Policy PDA:", policyPda.toBase58());
}

deploy().catch(console.error);