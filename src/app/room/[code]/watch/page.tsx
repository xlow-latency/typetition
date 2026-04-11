import { RoomWatch } from "@/components/room/room-watch";

type Props = {
  params: Promise<{ code: string }>;
};

export default async function RoomWatchPage(props: Props) {
  const { code } = await props.params;

  return (
    <div className="flex min-h-full flex-1 flex-col bg-zinc-50 font-sans dark:bg-black">
      <RoomWatch key={code} routeCode={code} />
    </div>
  );
}
