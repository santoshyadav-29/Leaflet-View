import { SyncedImageViewer } from "./components/SyncedImageViewer";

const SAMPLE_IMAGE = "/cubinia.png";

export default function App() {
  return (
    <div className="h-screen w-screen overflow-hidden bg-white">
      <SyncedImageViewer src={SAMPLE_IMAGE} className="h-full w-full" />
    </div>
  );
}
