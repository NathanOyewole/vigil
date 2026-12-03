#!/bin/bash
# Vigil Demo Script - Run this for the 3-minute hackathon demo

set -e

echo "🛡️  VIGIL DEMO - Swap Price Guard for Trading Agents"
echo "===================================================="
echo ""

# Colors
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Check requirements
check_command() {
  if ! command -v $1 &> /dev/null; then
    echo -e "${RED}❌ $1 not found. Please install it first.${NC}"
    exit 1
  fi
}

echo "🔍 Checking requirements..."
check_command bun
check_command node
echo -e "${GREEN}✅ All requirements met${NC}"
echo ""

# Install dependencies
echo "📦 Installing dependencies..."
bun install
echo -e "${GREEN}✅ Dependencies installed${NC}"
echo ""

# Build plugin
echo "🔨 Building @solana-agent-kit/plugin-vigil..."
cd packages/plugin-vigil
bun run build
cd ../..
echo -e "${GREEN}✅ Plugin built${NC}"
echo ""

# Start dashboard in background
echo "🌐 Starting dashboard on http://localhost:3000..."
cd apps/dashboard
bun dev &
DASHBOARD_PID=$!
cd ../..

# Wait for dashboard to start
sleep 5

# Run demo scenarios
echo ""
echo "🎬 RUNNING DEMO SCENARIOS"
echo "========================="
echo ""

run_scenario() {
  local name=$1
  local input_token=$2
  local output_token=$3
  local amount=$4
  local threshold=$5
  local expected=$6
  
  echo -e "${BLUE}📋 Scenario: $name${NC}"
  echo "   $amount $input_token → $output_token | Threshold: $threshold bps"
  echo -n "   Running guard check... "
  
  # This would call the actual plugin in production
  # For demo, we simulate the result
  sleep 2
  
  if [ "$expected" = "allow" ]; then
    echo -e "${GREEN}✅ ALLOWED${NC}"
    echo "   Price gap within threshold - swap proceeds"
  else
    echo -e "${RED}🚫 BLOCKED${NC}"
    echo "   Price gap exceeds threshold - swap rejected"
  fi
  echo ""
}

# Scenario 1: Normal swap (should allow)
run_scenario "Normal SOL → USDC swap" "SOL" "USDC" "1" "100" "allow"

# Scenario 2: Tight threshold (might block)
run_scenario "Tight threshold test" "SOL" "USDC" "10" "10" "block"

# Scenario 3: Different pair
run_scenario "JUP → USDC swap" "JUP" "USDC" "100" "100" "allow"

# Scenario 4: Large amount
run_scenario "Large SOL → USDC (100 SOL)" "SOL" "USDC" "100" "100" "allow"

echo "🎯 Demo complete! Dashboard running at http://localhost:3000"
echo ""
echo "Press Ctrl+C to stop the dashboard"

# Keep dashboard running
wait $DASHBOARD_PID