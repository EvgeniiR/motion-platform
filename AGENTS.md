# Working agreements

Start with the [README](README.md) for the product scope. Read [the deployment notes](infra/README.md)
when changing routing, browser storage, authentication, publishing, or hosting. Check the current
code and tests before relying on older notes. Read the relevant architecture documentation and
decision records when available. If `AGENTS.local.md` exists in the main checkout, follow its
local agreements and keep the file out of Git.

## Product and language

- Design for teachers preparing scenes and for teachers and students presenting solutions on a PC
  or interactive whiteboard. Keep the classroom actions usable with a mouse or by touch. Discuss
  material changes to the subject or audience described in the README with the user.
- Generate problem statements from the scene, stated givens and question. Base automatic answers
  on those givens. Keep teacher- and student-authored solution steps editable throughout the
  sandbox, including for questions outside the solver's coverage.
- Write repository artifacts in English. Keep interface translations separate from stored data and
  preserve the wording of authored problems and solutions.

## Implementation and documentation

- Judge a change by its correctness, completeness and architectural coherence. Let the scope of the
  task determine the size of the diff. Refactor or update affected modules together when needed to
  keep the model consistent and avoid duplicating rules.
- Give each domain rule one owner. Account for existing saved data, retries and concurrent changes
  where relevant.
- Keep the README focused on the product and how to run it. When implementation exists, document
  module responsibilities, data flow and shared invariants in `docs/architecture.md`. Add an API
  contract when shared clients need one. Update the affected documentation when behavior changes.
- Use `docs/adr.md` for stable decisions where a real alternative was considered and the rationale
  would otherwise be easy to lose. Record the choice, rationale and accepted trade-off. Keep routine
  plans, handoffs and logs in the conversation or outside the repository.

## Verification

- Use motion and work-rate problems from [Reshu EGE's advanced mathematics collection](https://ege.sdamgia.ru/)
  as reference cases when assessing coverage of these topics.
- For ambiguous classroom usability feedback, reproduce the issue in a representative lesson.
  Ask an independent agent to compare plausible alternatives before choosing an implementation.
  Distinguish browser observations from validation in a classroom.
- Run the affected checks through the project's normal entry points. Cover the user-facing behavior
  and failure cases relevant to the change. Browser checks should wait for observable state.
- For deployment changes, use the coexistence checks in the [deployment notes](infra/README.md).
