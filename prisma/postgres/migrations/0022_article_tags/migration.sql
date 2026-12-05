CREATE UNIQUE INDEX "items_library_id_id_key" ON "items" ("library_id", "id");

CREATE TABLE "tags" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "library_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "name_key" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "tags_library_id_fkey" FOREIGN KEY ("library_id") REFERENCES "libraries" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "tags_library_id_name_key_key" ON "tags" ("library_id", "name_key");
CREATE UNIQUE INDEX "tags_library_id_id_key" ON "tags" ("library_id", "id");

CREATE TABLE "item_tags" (
    "library_id" TEXT NOT NULL,
    "item_id" TEXT NOT NULL,
    "tag_id" TEXT NOT NULL,
    PRIMARY KEY ("library_id", "item_id", "tag_id"),
    CONSTRAINT "item_tags_library_id_item_id_fkey" FOREIGN KEY ("library_id", "item_id") REFERENCES "items" ("library_id", "id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "item_tags_library_id_tag_id_fkey" FOREIGN KEY ("library_id", "tag_id") REFERENCES "tags" ("library_id", "id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "item_tags_library_id_tag_id_item_id_idx" ON "item_tags" ("library_id", "tag_id", "item_id");
