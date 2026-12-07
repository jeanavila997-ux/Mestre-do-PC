import test from "node:test";
import assert from "node:assert/strict";
import {
  filterSkills,
  applySkillShortcut,
  buildAttachmentContext,
} from "../../v10/chat-integrado/chat-utils.js";

test("filtra skills pelo texto digitado depois de /", () => {
  const skills = [
    { id: "diagnostico-rede", title: "Diagnóstico de rede" },
    { id: "limpeza-pc", title: "Limpeza do PC" },
  ];

  assert.deepEqual(filterSkills(skills, "rede").map((skill) => skill.id), ["diagnostico-rede"]);
});

test("não limita a 8 e prioriza correspondências mais fortes", () => {
  const many = Array.from({ length: 12 }, (_, i) => ({ id: `skill-${i}`, title: `Skill ${i}` }));
  assert.equal(filterSkills(many, "").length, 12);
  assert.equal(filterSkills(many, "", 3).length, 3);

  const ranked = filterSkills([
    { id: "xax", title: "contém no id" },
    { id: "ab", title: "prefixo de id" },
    { id: "zzz", title: "alpha" },
    { id: "a", title: "exata" },
  ], "a");
  assert.deepEqual(ranked.map((skill) => skill.id), ["a", "ab", "zzz", "xax"]);
});

test("busca multi-palavra exige todos os tokens e ignora acentos", () => {
  const skills = [
    { id: "limpeza-rapida", title: "Limpeza rápida completa", tags: ["ram"] },
    { id: "limpeza", title: "Limpeza" },
    { id: "checa-ram", title: "Checa RAM", tags: ["temp"] },
  ];
  assert.deepEqual(filterSkills(skills, "limpeza rápida").map((s) => s.id), ["limpeza-rapida"]);
  assert.deepEqual(filterSkills(skills, "limpeza").map((s) => s.id), ["limpeza", "limpeza-rapida"]);
});

test("expande um atalho de skill para contexto do chat", () => {
  const skills = [{ id: "diagnostico-rede", title: "Diagnóstico de rede", body: "Analise conectividade." }];

  assert.deepEqual(
    applySkillShortcut("/diagnostico-rede verifique o DNS", skills),
    {
      matched: true,
      skill: skills[0],
      text: "Use a skill \"Diagnóstico de rede\" como contexto de trabalho.\n\nAnalise conectividade.\n\nPedido do usuário: verifique o DNS",
    },
  );
});

test("mantém texto normal quando o atalho não existe", () => {
  assert.deepEqual(applySkillShortcut("/nao-existe teste", []), { matched: false, text: "/nao-existe teste" });
});

test("monta contexto de anexos sem incluir imagens como texto", () => {
  const result = buildAttachmentContext("resuma", [
    { name: "notas.md", content: "conteúdo das notas", kind: "text" },
    { name: "foto.png", kind: "image", base64: "abc" },
  ]);

  assert.equal(result.text, "resuma\n\n--- Arquivos anexados ---\n[notas.md]\nconteúdo das notas");
  assert.deepEqual(result.images, ["abc"]);
});
