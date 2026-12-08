import express, { type Express } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import { clerkMiddleware } from "@clerk/express";
import { publishableKeyFromHost } from "@clerk/shared/keys";
import router from "./routes";
import { logger } from "./lib/logger";
import {
  CLERK_PROXY_PATH,
  clerkProxyMiddleware,
  getClerkProxyHost,
} from "./middlewares/clerkProxyMiddleware";

const app: Express = express();

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use(CLERK_PROXY_PATH, clerkProxyMiddleware());
const configuredCorsValues = [
  process.env["REPLIT_DEV_DOMAIN"],
  process.env["REPLIT_DOMAINS"],
  process.env["EXPO_PUBLIC_DOMAIN"],
].flatMap((value) => value?.split(",") ?? []);

const allowedCorsHosts = new Set(
  configuredCorsValues
    .map((value) => value.trim())
    .filter(Boolean)
    .map((value) => {
      try {
        return new URL(value.includes("://") ? value : `https://${value}`).host.toLowerCase();
      } catch {
        return "";
      }
    })
    .filter(Boolean),
);

app.use(cors({
  origin(origin, callback) {
    if (!origin) {
      callback(null, true);
      return;
    }
    try {
      const requestUrl = new URL(origin);
      const isLocalDevelopment =
        process.env["NODE_ENV"] !== "production" &&
        ["localhost", "127.0.0.1"].includes(requestUrl.hostname);
      callback(null, allowedCorsHosts.has(requestUrl.host.toLowerCase()) || isLocalDevelopment);
    } catch {
      callback(null, false);
    }
  },
}));
app.use(express.json({ limit: "15mb" }));
app.use(express.urlencoded({ extended: true }));

app.use(
  clerkMiddleware((req) => ({
    publishableKey: publishableKeyFromHost(
      getClerkProxyHost(req) ?? "",
      process.env.CLERK_PUBLISHABLE_KEY,
    ),
  })),
);

app.use("/api", router);

export default app;
