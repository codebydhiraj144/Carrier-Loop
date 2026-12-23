import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendRoot = path.resolve(__dirname, "..");

dotenv.config({ path: path.join(backendRoot, ".env") });
if (!process.env.MONGO_URI && !process.env.JWT_SECRET) {
  dotenv.config({ path: path.resolve(backendRoot, "../.env") });
}
