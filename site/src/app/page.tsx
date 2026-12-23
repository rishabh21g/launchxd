import { Agents } from '@/components/site/Agents';
import { Faq } from '@/components/site/Faq';
import { Features } from '@/components/site/Features';
import { Films } from '@/components/site/Films';
import { Closing, Footer } from '@/components/site/Footer';
import { Header } from '@/components/site/Header';
import { Hero } from '@/components/site/Hero';
import { Install } from '@/components/site/Install';
import { LinkButton } from '@/components/site/LinkButton';
import { MotionProvider } from '@/components/site/motion';
import { Section } from '@/components/site/Section';
import { Support } from '@/components/site/Support';
import { Steps } from '@/components/site/Steps';
import { Toaster } from '@/components/ui/sonner';

export default function Page() {
  return (
    <MotionProvider>
      <div className="fixed top-2 left-2 z-100 -translate-y-20 focus-within:translate-y-0"><LinkButton href="#main">Skip to the page</LinkButton></div>
      <Header />
      <main id="main">
        <Hero />
        <Films />
        <Section id="how" label="The editor" title="Point at it. Say what changes." text="It runs on your machine, with your own Claude Code account."><Steps /></Section>
        <Section id="editor" ground="on-tint" label="While it works" title="Nothing happens out of sight"><Features /></Section>
        <Section id="agents" label="Agents" title="Five agents, one craft" text="Each has its own job. To call one from your own agent, type the name under its title."><Agents /></Section>
        <Section id="install" ground="dark" label="Install" title="One command for everything"><Install /></Section>
        <Section id="faq" label="Questions" title="Good to know" split><Faq /></Section>
        <Section id="support" ground="on-tint" label="Support" title="Keep it going" text="LaunchXd is free and built by one person. If it saves you an afternoon, you can support the work." split>
          <div className="flex flex-wrap gap-3 lg:justify-end lg:pt-8"><Support size="lg" variant="default" /></div>
        </Section>
        <Closing />
      </main>
      <Footer />
      <Toaster position="bottom-right" />
    </MotionProvider>
  );
}
