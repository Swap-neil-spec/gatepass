import { signupOrigin } from "../hosts.js";
import "../../../signup/src/main.ts";

const jump = document.querySelector<HTMLAnchorElement>("#mint-jump");
if (jump) jump.href = `${signupOrigin()}/mint/`;
