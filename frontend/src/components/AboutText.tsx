import site from "virtual:site-config";
import { LinkedText } from "./common/LinkedText";
import { AnimatePresence, motion } from "framer-motion";
import { aboutParagraphs } from "../content/bioPresentation";
import { useMotionPreference } from "../hooks/useMotionPreference";

/**
 * The About text from bio.yaml, a paragraph per block between blank lines. A
 * new text (SUMMON's rewrite, or putting it back) fades in where the last one
 * faded out.
 */
export function AboutText({ text, original = true }: { text: string; original?: boolean }) {
  const reduceMotion = useMotionPreference();
  const paragraphs = aboutParagraphs(text);
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={text}
        className="about-text"
        initial={reduceMotion ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: reduceMotion ? 1 : 0 }}
        transition={{ duration: reduceMotion ? 0 : 0.25 }}
      >
        {paragraphs.map((paragraph, index) => (
          <p key={index}>
            <LinkedText text={paragraph} links={original ? site.hero.about_links : undefined} />
          </p>
        ))}
      </motion.div>
    </AnimatePresence>
  );
}
