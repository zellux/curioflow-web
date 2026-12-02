import { DELETE as deleteFolder, PATCH as renameFolder } from "@/app/api/source-folders/route";
import { mobileV1AccessGuard } from "@/server/mobile-access-guard";

export async function PATCH(request: Request) {
  const accessError = await mobileV1AccessGuard();
  return accessError ?? renameFolder(request);
}

export async function DELETE(request: Request) {
  const accessError = await mobileV1AccessGuard();
  return accessError ?? deleteFolder(request);
}
