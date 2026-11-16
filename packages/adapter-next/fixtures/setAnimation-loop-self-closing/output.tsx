import * as motion from "motion/react-client";

export default function Page() {
  return (
    <main>
      <motion.img src="/a.png" alt="" animate={{ y: -8 }} transition={{ type: "tween", duration: 2, ease: "easeInOut", repeat: Infinity, repeatType: "mirror" }} />
    </main>
  );
}
