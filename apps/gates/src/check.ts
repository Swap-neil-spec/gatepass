import { verify } from "gatepass-verify";
import flight from "../../../gatepass-verify/fixtures/afr/published/flight.jsonl?raw";
import flightKey from "../../../gatepass-verify/fixtures/afr/published/signing.pub?raw";
import { chainState } from "./model/present.js";
import { renderVerifier } from "./view.js";

export { chainState, flight, flightKey, renderVerifier, verify };
