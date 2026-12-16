import fs from "fs";
import path from "path";

const packageFile = path.join(process.cwd(), "./package.json");
const manifestFile = path.join(process.cwd(), "./static/manifest.json");

const packageJson = JSON.parse(fs.readFileSync(packageFile, "utf-8"));
const version = packageJson.version;

const manifestJson = JSON.parse(fs.readFileSync(manifestFile, "utf-8"));
if (manifestJson.version !== version) {
  manifestJson.version = version;
  fs.writeFileSync(manifestFile, JSON.stringify(manifestJson, null, 2) + "\n", "utf-8");
  console.log(`Version ${version} updated in ${manifestFile}`);
} else {
  console.log(`Manifest version ${version} is already up to date.`);
}
