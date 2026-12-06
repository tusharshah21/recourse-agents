import { Composition } from "remotion";
import { FPS, RecourseVideo, totalFrames } from "./Video";

export const RemotionRoot: React.FC = () => <Composition id="Recourse" component={RecourseVideo} durationInFrames={totalFrames()} fps={FPS} width={1920} height={1080} />;
