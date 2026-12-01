import { route } from "../../../../../../server/core/http";
import { autopostVideoFile } from "../../../../../../server/autopostJobs";

/** A finished marketing video, public: Instagram and Facebook fetch it from here to post it. */
export const GET = route<{ brand: string; file: string }>(async (req, { brand, file }) => autopostVideoFile(req, brand, file));
