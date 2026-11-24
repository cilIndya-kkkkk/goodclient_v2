import { definePatch } from "../modUtils.js";

// Ship routes + shipControl (recall/intercept) are disabled in this build.
// The compressed ship-draw function merged all declarations into a single
// `for(var ...)` statement, leaving no clean statement boundary to inject into
// (injecting produced invalid JS like `for(var oR=ix, var __fx...`).
// Needs a re-designed injection point if re-enabled. See README_DEV.md.
export default definePatch((modUtils) => {
  modUtils.waitForMinification(() => {
    console.warn("[shipRoutes] disabled in this build: no clean injection point in the ship draw function; routes/intercept off");
  });
});
