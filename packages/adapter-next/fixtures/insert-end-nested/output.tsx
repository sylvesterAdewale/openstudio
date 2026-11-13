export default function Page() {
  return (
    <main className="flex flex-col gap-4">
      <h1 className="text-4xl font-bold">Hello</h1>
      <p>Welcome to the site.</p>
      <Button variant="primary" />
      <div className="flex gap-2">
        <span>A</span>
        <img src="/a.png" alt="" />
      </div>
    </main>
  );
}
