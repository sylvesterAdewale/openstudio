export default function Page() {
  return (
    <main className="flex flex-col gap-4">
      <h1 className="text-4xl font-bold">Hello</h1>
      <p>a &lt; b {'{'}c{'}'} &amp; d</p>
      <Button variant="primary" />
    </main>
  );
}
