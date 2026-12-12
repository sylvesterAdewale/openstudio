import { Navbar } from '@/components/ui/navbar';
import { Pricing } from '@/components/ui/pricing';

export default function PricingPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 lg:justify-start lg:items-center">
      <Navbar>
        <a href="#">Features</a>
        <a href="#">Pricing</a>
        <a href="#">About</a>
      </Navbar>
      <h1 className="text-4xl font-semibold">Pricing</h1>
      <Pricing>
        <article>
          <h3>Starter</h3>
          <p>$0</p>
          <ul>
            <li>One project</li>
            <li>Community support</li>
          </ul>
          <a href="#">Choose Starter</a>
        </article>
        <article>
          <h3>Pro</h3>
          <p>$12</p>
          <ul>
            <li>Unlimited projects</li>
            <li>Email support</li>
          </ul>
          <a href="#">Choose Pro</a>
        </article>
        <article>
          <h3>Team</h3>
          <p>$40</p>
          <ul>
            <li>Everything in Pro</li>
            <li>Shared library</li>
          </ul>
          <a href="#">Choose Team</a>
        </article>
      </Pricing>
    </main>
  );
}
