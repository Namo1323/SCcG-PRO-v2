import serverless from "serverless-http";
import express from "express";
import { getTotalIps, getRandomIp } from "../../src/scanner/cidr";
import { probeHttp } from "../../src/scanner/prober";

const app = express();
app.use(express.json());

app.post("/api/scan-ip", async (req, res) => {
  const { ip, timeout } = req.body;
  const sniperList = ["speed.cloudflare.com", "www.cloudflare.com", "cloudflare.com"];
  const sni = sniperList[Math.floor(Math.random() * sniperList.length)];
  
  try {
      const httpRes = await probeHttp(ip, 443, timeout || 1000, sni);
      res.json({ ...httpRes, ip });
  } catch (e) {
      res.json({ ip, success: false, latency: timeout || 1000 });
  }
});

app.get("/api/random-ips", (req, res) => {
  const count = parseInt(req.query.count as string) || 100;
  const ips = new Set<string>();
  while(ips.size < count) {
      ips.add(getRandomIp());
  }
  res.json({ ips: Array.from(ips) });
});

app.post("/api/get-total-ips", (req, res) => {
  try {
    const count = getTotalIps();
    res.json({ count });
  } catch (e) {
    console.error(e);
    res.json({ count: 48682000 });
  }
});

export const handler = serverless(app);
