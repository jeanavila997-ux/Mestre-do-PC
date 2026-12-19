// O contexto do usuário entra só em argv. Este texto nunca é interpolado.
export const ANALISAR_PRINT_SCRIPT = `
import sys, os, json, winreg
try:
    k = winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Environment")
    key = winreg.QueryValueEx(k, "TYPESAFE_API_KEY")[0]
    os.environ["TYPESAFE_API_KEY"] = key
except Exception:
    pass

from PIL import Image as PILImage
from typesafe_sdk import Choice, Noul, Image, TypeSafeClient
import io

img_path = sys.argv[1]
contexto = sys.argv[2] if len(sys.argv) > 2 else ""
img = PILImage.open(img_path)
w, h = img.size
if min(w, h) < 280:
    canvas = PILImage.new("RGB", (512, 512), (255, 255, 255))
    img = img.convert("RGBA")
    canvas.paste(img, ((512 - w) // 2, (512 - h) // 2), img)
    img = canvas

if max(img.size) > 1568:
    r = 1568.0 / max(img.size)
    img = img.resize((round(img.size[0] * r), round(img.size[1] * r)))

buf = io.BytesIO()
img.save(buf, format="PNG")

instrucao = "Classifique o erro visível na imagem \`print\`. Considere o contexto: " + contexto
with TypeSafeClient(
    model="jev-1.14.0",
    headers={"TypeSafe-Danger-Zone-Images": "true"},
    timeout=60,
    retry=None,
) as client:
    questions = {
        "categoria": Choice(
            instructions=instrucao,
            criteria={
                "bsod": "Tela azul da morte (BSOD) com código de parada.",
                "driver": "Erro de driver de vídeo/Geforce/NVIDIA/AMD.",
                "instalador": "Assistente de instalação (wizard, próximo, concluir).",
                "update": "Tela de Windows Update (baixando, instalando, reiniciar).",
                "dialogo": "Diálogo de erro/confirmação/permissão (UAC, app crash).",
                "outro": "Nenhum dos acima (desktop normal, app rodando, etc.)."
            },
        ),
        "dialogo_aberto": Noul(
            instructions="Há um diálogo de erro, confirmação ou UAC aberto na imagem \`print\`?"
        ),
    }
    resp = client.system_one(
        state={"print": Image(buf.getvalue())},
        questions=questions,
    )

def _typed(key, kind):
    a = resp.answers.get(key)
    return a if a is not None and a.type == kind else None

choice = _typed("categoria", "choice")
noul = _typed("dialogo_aberto", "noul")
result = {
    "categoria": choice.choice if choice else "erro",
    "confianca_categoria": choice.confidence if choice else 0,
    "probabilidades": choice.probabilities if choice else {},
    "dialogo_aberto": noul.noul if noul else None,
    "usage": {"input": resp.usage.input_tokens or 0, "output": resp.usage.output_tokens or 0}
}
print(json.dumps(result, ensure_ascii=False))
`;

export function analisarPrintInvocation(python, imagePath, contexto) {
  return {
    command: python,
    args: ["-c", ANALISAR_PRINT_SCRIPT, String(imagePath), String(contexto ?? "")],
  };
}
