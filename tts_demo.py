#!/usr/bin/env python
"""
Script de demonstração: Text-to-Audio com Kokoro TTS

Este script demonstra:
1. Text-to-Speech (TTS) usando Kokoro - converte texto em áudio
2. Opcional: Speech-to-Text (ASR) usando Whisper - converte áudio em texto

Pré-requisitos:
- Python 3.12+
- Pacotes: kokoro-tts, openai-whisper, soundfile, torch
- Modelos: kokoro-v1.0.onnx e voices-v1.0.bin (baixados automaticamente)
"""

import os
import sys
import tempfile
import soundfile as sf
from kokoro_tts import Kokoro


def text_to_speech_kokoro():
    """
    Converte texto em áudio usando Kokoro TTS.
    
    Suporta idiomas: en-us, en-gb, fr-fr, it, ja, cmn
    """
    print("=" * 60)
    print("TEXT-TO-SPEECH COM KOKORO TTS")
    print("=" * 60)
    
    try:
        # Verificar se os modelos existem, senão baixar
        model_path = 'kokoro-v1.0.onnx'
        voices_path = 'voices-v1.0.bin'
        
        if not os.path.exists(model_path):
            print("Baixando modelo Kokoro...")
            import requests
            model_url = 'https://github.com/nazdridoy/kokoro-tts/releases/download/v1.0.0/kokoro-v1.0.onnx'
            print(f"Download de: {model_url}")
            response = requests.get(model_url, stream=True)
            with open(model_path, 'wb') as f:
                for chunk in response.iter_content(chunk_size=8192):
                    f.write(chunk)
            print(f"Modelo salvo: {model_path}")
            
        if not os.path.exists(voices_path):
            print("Baixando vozes...")
            voices_url = 'https://github.com/nazdridoy/kokoro-tts/releases/download/v1.0.0/voices-v1.0.bin'
            print(f"Download de: {voices_url}")
            response = requests.get(voices_url, stream=True)
            with open(voices_path, 'wb') as f:
                for chunk in response.iter_content(chunk_size=8192):
                    f.write(chunk)
            print(f"Vozes salvas: {voices_path}")
        
        # Inicializar o motor Kokoro
        kokoro = Kokoro(model_path, voices_path)
        
        # Texto para converter em fala
        # Kokoro suporta: en-us, en-gb, fr-fr, it, ja, cmn
        texto = "Hello! This is a test of text-to-speech using Kokoro TTS."
        
        print(f"Texto: {texto}")
        print("Gerando áudio...")
        
        # Gerar áudio
        audio_data, sample_rate = kokoro.create(
            texto, 
            voice='af_heart', 
            lang='en-us', 
            speed=1.0
        )
        
        print(f"Taxa de amostragem: {sample_rate} Hz")
        print(f"Duração do áudio: {len(audio_data) / sample_rate:.2f} segundos")
        
        # Salvar em arquivo WAV
        output_file = "output_kokoro.wav"
        sf.write(output_file, audio_data, sample_rate)
        
        print(f"✓ Áudio salvo em: {output_file}")
        print(f"✓ Tamanho do arquivo: {os.path.getsize(output_file)} bytes")
        print()
        
        return output_file
        
    except Exception as e:
        print(f"✗ Erro no TTS: {e}")
        import traceback
        traceback.print_exc()
        return None


def speech_to_text_whisper(audio_file=None):
    """
    Converte áudio em texto usando Whisper.
    
    Nota: Requer ffmpeg ou sox para ser instalado e adicionado ao PATH.
    Ver: https://github.com/openai/whisper#requirements
    """
    print("=" * 60)
    print("SPEECH-TO-TEXT COM WHISPER")
    print("=" * 60)
    
    try:
        import whisper
        
        # Carregar modelo Whisper
        print("Carregando modelo Whisper (base)...")
        model = whisper.load_model("base")
        
        # Determinar qual arquivo de áudio usar
        if audio_file is None:
            audio_file = "output_kokoro.wav"
        
        # Converter para caminho absoluto
        audio_file = os.path.abspath(audio_file)
        
        if not os.path.exists(audio_file):
            print(f"✗ Arquivo de áudio não encontrado: {audio_file}")
            print("Gerando áudio primeiro...")
            audio_file = text_to_speech_kokoro()
            audio_file = os.path.abspath(audio_file)
        
        print(f"Transcrevendo áudio: {audio_file}")
        
        # Tentativa de transcrição
        try:
            result = model.transcribe(audio_file)
            text = result['text']
            language = result['language']
            print(f"✓ Texto transcrito: '{text}'")
            print(f"✓ Idioma detectado: {language}")
            print()
            return text
        except Exception as e:
            if "FFmpeg" in str(e) or "sox" in str(e).lower():
                print(f"⚠ Erro do Whisper (dependência de áudio): {e}")
                print("Dica: Instale ffmpeg ou sox para melhor suporte a formatos de áudio")
                print("Ou use o modo TTS apenas.")
            else:
                print(f"✗ Erro no Whisper: {e}")
            print()
            return None
        
    except ImportError:
        print("⚠ Módulo Whisper não disponível")
        print("Instale com: pip install openai-whisper soundfile torch")
        print("Ou use o modo TTS apenas.")
        print()
        return None


def list_kokoro_voices():
    """Lista vozes disponíveis do Kokoro."""
    print("=" * 60)
    print("VOZES DISPONÍVEIS NO KOKORO")
    print("=" * 60)
    
    try:
        kokoro = Kokoro('kokoro-v1.0.onnx', 'voices-v1.0.bin')
        voices = kokoro.voices
        voice_names = list(voices.keys())
        
        print(f"Total de vozes: {len(voice_names)}")
        print()
        
        # Categorizar por gênero
        male_voices = [v for v in voice_names if v.startswith('am_') or v.startswith('bm_')]
        female_voices = [v for v in voice_names if v.startswith('af_') or v.startswith('bf_')]
        other_voices = [v for v in voice_names if not v.startswith(('af_', 'am_', 'bf_', 'bm_'))]
        
        print("Vozes Masculinas:")
        for v in male_voices[:10]:
            print(f"  {v}")
        
        print("\nVozes Femininas:")
        for v in female_voices[:10]:
            print(f"  {v}")
        
        if len(female_voices) > 10:
            print(f"  ... e mais {len(female_voices) - 10} vozes femininas")
        
        print("\nOutras vozes:")
        for v in other_voices[:5]:
            print(f"  {v}")
        
        print()
        return voice_names
        
    except Exception as e:
        print(f"✗ Erro ao listar vozes: {e}")
        import traceback
        traceback.print_exc()
        return []


def main():
    """Função principal - demonstração de TTS."""
    print("\n🎤 SISTEMA DE TEXTO PARA ÁUDIO 🎤\n")
    
    # 1. Listar vozes disponíveis
    voices = list_kokoro_voices()
    
    # 2. Text-to-Speech
    print("-" * 60)
    audio_file = text_to_speech_kokoro()
    
    # 3. Resumo
    print("=" * 60)
    print("RESUMO")
    print("=" * 60)
    if audio_file and os.path.exists(audio_file):
        size = os.path.getsize(audio_file)
        print(f"✓ Áudio gerado: {audio_file} ({size} bytes)")
        print(f"✓ Taxa de amostragem: 24000 Hz")
        print(f"✓ Duração: ~{len(sf.read(audio_file)[0]) / 24000:.2f} segundos")
    
    # Informação sobre Whisper
    print()
    print("Sobre o Whisper:")
    print("  • Requer ffmpeg ou sox instalados no sistema")
    print("  • Para instalar: winget install --id GNU.FFmpeg")
    print("  • Ou use: pip install ffmpeg-python")
    print("  • O script demonstra TTS funcional completo")
    
    print("\n✅ Demonstração concluída!")
    print("\nPróximos passos:")
    print("- Experimente diferentes vozes: af_heart, am_adam, bf_emma, etc.")
    print("- Para Whisper: instale ffmpeg e rode o script novamente")
    print("- Consulte: https://github.com/thewh1teagle/kokoro-onnx")


if __name__ == "__main__":
    main()