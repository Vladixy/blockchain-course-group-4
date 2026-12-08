import { RPC_GATEWAY_PATH } from "@group4/shared";
import type { AppConfig } from "./env.ts";

// only place that branches on mode
export interface ModeSettings {
  name: "local" | "deployed";
  cookieSecure: boolean;
  // loopback cloudflared proxy
  trustProxy: boolean;
  // null uses socket address
  clientAddressHeader: string | null;
  rpcGatewayEnabled: boolean;
  // for browser wallets
  advertisedRpcUrl: string;
}

export function modeSettings(config: AppConfig): ModeSettings {
  if (config.deployed) {
    return {
      name: "deployed",
      cookieSecure: true,
      trustProxy: true,
      clientAddressHeader: "cf-connecting-ip",
      rpcGatewayEnabled: true,
      advertisedRpcUrl: `${config.publicOrigin}${RPC_GATEWAY_PATH}`,
    };
  }
  return {
    name: "local",
    cookieSecure: false,
    trustProxy: false,
    clientAddressHeader: null,
    rpcGatewayEnabled: false,
    advertisedRpcUrl: config.rpcUrl,
  };
}
