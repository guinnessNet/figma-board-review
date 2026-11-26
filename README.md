# figma-board-review

Figma로 만든 개발 전달 보드(화면 기획서)를 검수하는 Claude Code 스킬입니다. 개발자가 이 보드만 보고 구현할 때 되물어야 하는 곳을 찾고, 고칠 내용을 **승인 페이지**로 만들어 기획자가 항목마다 승인·부분 승인·거절·보류를 고르게 합니다.

## 무엇을 하는가

1. **검수**: 보드를 개발자의 눈으로 읽어 정책 모순, 빠진 업무 결과, 그림과 설명의 어긋남, 설명 없이 처음 나오는 말을 찾습니다. 글 묶음을 통째로 읽는 검수는 모순을, 프레임을 한 장씩 읽는 검수는 누락을 찾습니다.
2. **사실 확인**: 찾은 지적을 코드나 정본 문서와 대조해 사실인 것만 남깁니다.
3. **가르기**: 확실한 것은 바로 고치고, 애매한 것만 승인 페이지에 올립니다.
4. **승인 페이지**: 항목마다 「현재 → 제안」을 줄 단위로 보여 줍니다. 기획자는 승인, 부분 승인, 거절, 보류 가운데 하나를 고르고, 줄마다 메모를 달 수 있습니다.
5. **반영**: 기획자가 「반영」이라고 하면 아직 반영하지 않은 결정만 읽어 보드에 반영하고, 끝난 항목을 「반영 완료」로 표시합니다. 기획자는 반영이 진행되는 동안에도 계속 고를 수 있습니다.

승인 페이지는 Claude의 Artifact 기능(문서 저장소 포함)으로 게시하면 고른 내용이 바로 저장되어 Claude가 읽을 수 있습니다. Artifact가 없으면 로컬 웹 서버로 열고 「결정 내보내기」로 파일을 받아 전달합니다.

## 폴더

| 경로 | 내용 |
|---|---|
| `figma-board-review/SKILL.md` | 스킬 본문. 목표, 절차, 판정 기준 |
| `figma-board-review/references/프레임읽기검수.md` | 프레임을 한 장씩 읽는 검수 방법 |
| `figma-board-review/references/승인페이지.md` | 승인 페이지 절차: 가르는 기준, 짧은 형식, 반영 규칙 |
| `figma-board-review/references/` 나머지 | 지적 유형, 보고서 양식, 분담 검수, 정책 충돌 검수 등 |
| `figma-board-review/templates/` | 승인 페이지(`approval-page.html`), 항목 합치기(`build_findings.py`), 결정 읽기(`read_decisions.py`), 예시 |
| `figma-board-review/scripts/` | 보드 기계 검증 스크립트(Figma 플러그인 API로 실행) |
| `figma-board-review/tests/` | 스크립트 테스트 |

승인 페이지만 따로 쓰려면 `figma-board-review/templates/README.md`부터 읽으면 됩니다. Figma가 아닌 문서 검수에도 「현재 → 제안」 형식만 맞추면 쓸 수 있습니다.

## 설치

```bash
git clone https://github.com/guinnessNet/figma-board-review.git
ln -s "$(pwd)/figma-board-review/figma-board-review" ~/.claude/skills/figma-board-review
```

Claude Code를 다시 열면 스킬 목록에 `figma-board-review`가 나옵니다. 「전달 보드 검수해 줘」, 「승인 페이지 만들어 줘」처럼 요청하면 됩니다.

## 필요한 것

- Claude Code
- Figma MCP(보드를 읽고 고칠 때)
- 승인 페이지를 Claude에 게시하려면 Artifact 기능. 없으면 로컬 웹 서버로 대신합니다.
- Python 3(템플릿 스크립트), Node.js(스크립트 테스트)

## 알아 둘 것

- 스킬 본문에 `figma-screens`, `figma-wireframe-review` 같은 다른 스킬 이름이 나옵니다. 검수 결과를 보드에 반영하거나 와이어프레임을 따로 읽는 스킬인데, 이 저장소에는 들어 있지 않습니다. 없어도 검수와 승인 페이지는 쓸 수 있고, 반영은 Figma MCP로 직접 하면 됩니다.
- `scripts/board_check.js`의 `CONFIG`(페이지 이름, 화면 번호 형식, 역할 이름, 예시 조직 이름)는 예시 값입니다. 자기 프로젝트에 맞게 바꿔야 검사가 제대로 걸립니다.
- 실제 프로젝트에서 모은 회귀 사례 파일은 공개본에 넣지 않았습니다.
- 문서는 한국어입니다.

## 라이선스

MIT
