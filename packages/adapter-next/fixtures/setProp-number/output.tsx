export default function Page() {
  return (
    <main className="flex flex-col gap-4">
      <h1 className="text-4xl font-bold">Hello</h1>
      <p data-count={3}>Welcome to the site.</p>
      <Button variant="primary" />
    </main>
  );
}
