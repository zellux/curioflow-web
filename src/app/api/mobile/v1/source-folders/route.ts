import { DELETE as deleteFolder, PATCH as renameFolder, PUT as saveLayout } from "@/app/api/source-folders/route";
import { mobileV1AccessGuard } from "@/server/mobile-access-guard";

export async function PATCH(request: Request) {
  const accessError = await mobileV1AccessGuard();
  return accessError ?? renameFolder(request);
}

export async function DELETE(request: Request) {
  const accessError = await mobileV1AccessGuard();
  return accessError ?? deleteFolder(request);
}

export async function PUT(request: Request) {
  const accessError = await mobileV1AccessGuard();
  return accessError ?? saveLayout(request);
}
