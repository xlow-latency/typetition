import { RoomLobby } from "@/components/room/room-lobby";

type Props = {
  params: Promise<{ code: string }>;
};

export default async function RoomPage(props: Props) {
  const { code } = await props.params;

  return (
    <div className="flex min-h-full flex-1 flex-col bg-zinc-50 font-sans dark:bg-black">
      <RoomLobby routeCode={code} />
    </div>
  );
}
