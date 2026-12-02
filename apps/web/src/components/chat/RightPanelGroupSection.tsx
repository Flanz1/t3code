import { Schema } from "effect";
import { type ReactNode, useId } from "react";

import { useLocalStorage } from "../../hooks/useLocalStorage";
import { CollapsibleSectionHeader } from "../ui/collapsible-section-header";

/** A collapsible group of rows in a right-panel tab, remembered per device under `storageKey`. */
export function RightPanelGroupSection(props: {
  readonly label: string;
  readonly count: number;
  readonly storageKey: string;
  readonly defaultExpanded: boolean;
  /** The `<li>` rows. They are not mounted while the group is collapsed. */
  readonly children: ReactNode;
  /** One level down when the group sits under a row with its own heading. */
  readonly headingLevel?: "h3" | "h4";
}) {
  const Heading = props.headingLevel ?? "h3";
  const listId = useId();
  const [expanded, setExpanded] = useLocalStorage(
    props.storageKey,
    props.defaultExpanded,
    Schema.Boolean,
  );
  return (
    <section className="mb-3" aria-label={props.label}>
      <Heading>
        <CollapsibleSectionHeader
          expanded={expanded}
          aria-controls={listId}
          onClick={() => setExpanded((value) => !value)}
          accessory={<span className="font-normal tabular-nums">{props.count}</span>}
        >
          {props.label}
        </CollapsibleSectionHeader>
      </Heading>
      {/* The list stays mounted (empty) so aria-controls always names an element. */}
      <ul id={listId} className="flex flex-col">
        {expanded ? props.children : null}
      </ul>
    </section>
  );
}
