import IPCIDR from "ip-cidr";
import { AKAMAI_CIDRS } from "../akamai_cidrs";

// Simple IP string to big int for math
function ipToBigInt(ip: string): bigint {
    return ip.split('.').reduce((acc, curr) => (acc << 8n) + BigInt(curr), 0n);
}

function bigIntToIp(int: bigint): string {
    return [
        (int >> 24n) & 255n,
        (int >> 16n) & 255n,
        (int >> 8n) & 255n,
        int & 255n
    ].join('.');
}

export function getRandomIp(cidrs: string[] = AKAMAI_CIDRS): string {
    const cidr = cidrs[Math.floor(Math.random() * cidrs.length)];
    const ipc = new IPCIDR(cidr);
    const start = ipToBigInt(ipc.start());
    const end = ipToBigInt(ipc.end());
    
    // Generate random offset
    const diff = Number(end - start);
    const offset = Math.floor(Math.random() * diff);
    
    return bigIntToIp(start + BigInt(offset));
}

export function getTotalIps(cidrs: string[] = AKAMAI_CIDRS): number {
    return cidrs.reduce((total, cidr) => {
        const ipc = new IPCIDR(cidr);
        const start = ipToBigInt(ipc.start());
        const end = ipToBigInt(ipc.end());
        return total + Number(end - start + 1n);
    }, 0);
}

