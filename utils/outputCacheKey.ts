import type { JobOutputResponse } from "@/types/api";

/**
 * The image-cache key of an output's picture.
 *
 * <p>The presigned URL changes on every read of a job, so pictures are cached
 * by the output's id instead — otherwise each focus would fetch the same
 * picture again and flash. Since 4.0.0 one output can be TWO pictures: the
 * watermarked one, and the clean one a purchase reveals. They must not share
 * a key, or the clean picture would be answered from the cache with the
 * watermarked bytes and the purchase would appear to have done nothing.
 *
 * <p>Only a picture the server SAYS is clean gets the new key. Watermarked,
 * or unknown (a server before 4.0.0), keeps the key it always had — which is
 * also the key the watermarked copy sits under on disk from earlier builds.
 */
export function outputCacheKey(output: Pick<JobOutputResponse, "id" | "watermarked">): string {
    return output.watermarked === false ? `output-${output.id}-clean` : `output-${output.id}`;
}
