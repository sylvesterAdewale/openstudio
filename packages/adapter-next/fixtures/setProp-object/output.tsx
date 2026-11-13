export default function Page() {
  return (
    <main className="flex flex-col gap-4">
      <h1 className="text-4xl font-bold" style={{ opacity: 0.5, "z-index": 2 }}>Hello</h1>
      <p>Welcome to the site.</p>
      <Button variant="primary" />
    </main>
  );
}
