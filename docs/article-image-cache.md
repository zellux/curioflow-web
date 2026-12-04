# Article image cache

Back up `storage`, including `storage/article-images` and `storage/.article-image-key` if present. Web and worker need the same storage volume. Preserve `CURIOFLOW_SECRET_KEY` across restores to keep existing signed image links valid. Account export omits cached files.

Use **Refetch** to cache images for previously imported articles. The cache only processes body images from the Web article import pipeline. Legacy images without an article owner may stay on disk after deletion.

Deleted articles and key rotation revoke their server image links. Copies already downloaded to a browser or device can persist there.
