<script setup lang="ts" generic="Row">
export interface Column {
  key: string;
  label: string;
  numeric?: boolean;
  // css width on wide screens; pin a column whose cells change in place so the others hold still
  width?: string;
}

defineOptions({ inheritAttrs: false });
defineProps<{ columns: Column[]; rows: Row[]; rowKey: (row: Row) => string; caption: string }>();
// cells via slots named cell-<key>
defineSlots<Record<string, (props: { row: Row }) => unknown>>();
</script>

<template>
  <div class="surface">
    <table class="table" v-bind="$attrs">
      <caption class="visually-hidden">
        {{
          caption
        }}
      </caption>
      <thead>
        <tr>
          <th
            v-for="column in columns"
            :key="column.key"
            scope="col"
            :class="{ num: column.numeric }"
            :style="column.width ? { '--column-width': column.width } : undefined"
          >
            {{ column.label }}
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in rows" :key="rowKey(row)">
          <td
            v-for="column in columns"
            :key="column.key"
            :class="{ num: column.numeric }"
            :data-label="column.label"
          >
            <slot :name="`cell-${column.key}`" :row="row" />
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
.surface {
  min-width: 0;
  padding: var(--standalone-pad, var(--space-2) var(--space-3));
  background: var(--standalone-fill, var(--surface-section));
  border: var(--border-width) solid var(--standalone-line, var(--line-section));
  border-radius: var(--radius-panel);
  -webkit-backdrop-filter: var(--standalone-blur, var(--surface-blur));
  backdrop-filter: var(--standalone-blur, var(--surface-blur));
}

.table {
  width: 100%;
  border-collapse: collapse;
}

th {
  padding: var(--space-2) var(--space-3);
  border-bottom: var(--border-width) solid var(--line-section);
  color: var(--color-text-muted);
  font-size: var(--text-small);
  font-weight: var(--weight-regular);
  text-align: left;
}

td {
  padding: var(--space-2) var(--space-3);
  border-bottom: var(--border-width) solid var(--line-faint);
  vertical-align: middle;
  transition: border-color var(--duration-slow);
}

tbody tr:last-child td {
  border-bottom-color: transparent;
}

th.num,
td.num {
  text-align: right;
}

tbody tr {
  transition: background-color var(--duration-slow);
}

tbody tr:hover {
  background: var(--surface-row-hover);
}

tbody tr:hover td {
  border-bottom-color: var(--line-section);
}

/* narrower, pinned columns would crush the unpinned ones */
@media (min-width: 1100px) {
  th {
    width: var(--column-width, auto);
  }
}

@media (max-width: 720px) {
  thead {
    display: none;
  }

  tr {
    display: block;
    padding: var(--space-3) 0;
    border-bottom: var(--border-width) solid var(--line-faint);
  }

  tbody tr:last-child {
    border-bottom: 0;
  }

  td,
  td.num {
    display: flex;
    justify-content: space-between;
    gap: var(--space-4);
    padding: var(--space-1) 0;
    border: 0;
    text-align: right;
  }

  td::before {
    content: attr(data-label);
    color: var(--color-text-muted);
    font-size: var(--text-small);
    text-align: left;
  }
}

@media print {
  .surface {
    padding: 0;
    background: none;
    border: 0;
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
}
</style>
