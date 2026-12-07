import { TextReveal } from '@/components/ui/text-reveal';

export default function Page() {
  return (
    <main>
      <TextReveal text="Hello there" each={0.12} />
    </main>
  );
}
