import { useMemo } from "react";
import { motion } from "framer-motion";
import { useMotionPreference } from "../../../hooks/useMotionPreference";
import { SkillCategory } from "../../../types/Timeline";
import { DEFAULT_SKILL_COLOR } from "../../../utils/skillColor";

type SkillBubblesProps = {
  /** Every skill on the journey, in the order its entries bring them in. */
  skills: string[];
  /** How many of them show. The rest keep their places, invisible, so the
   *  cloud is its full height from the start. */
  shown: number;
  skillCategories: Record<string, SkillCategory>;
};

export function SkillBubbles({
  skills,
  shown,
  skillCategories,
}: SkillBubblesProps) {
  const reduceMotion = useMotionPreference();
  // Each skill's colour, from its category (already checked by timelineLoader).
  const colorBySkill = useMemo(() => {
    const colors: Record<string, string> = {};
    for (const category of Object.values(skillCategories)) {
      for (const skill of category.skills) colors[skill] = category.color;
    }
    return colors;
  }, [skillCategories]);

  return (
    <div className="skill-bubbles">
      {skills.map((skill, index) => {
        const color = colorBySkill[skill] ?? DEFAULT_SKILL_COLOR;
        const on = index < shown;
        return (
          <motion.span
            key={skill}
            className="skill-bubble"
            // 20 and 80 are alpha pairs: a light tint, and a border strong
            // enough to carry the category's colour; the text is the theme's.
            style={{
              backgroundColor: `${color}20`,
              borderColor: `${color}80`,
              visibility: on ? "visible" : "hidden",
            }}
            initial={reduceMotion ? false : { opacity: 0, scale: 0.8 }}
            animate={on ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.8 }}
            transition={{ duration: reduceMotion ? 0 : 0.3 }}
          >
            {skill}
          </motion.span>
        );
      })}
    </div>
  );
}
