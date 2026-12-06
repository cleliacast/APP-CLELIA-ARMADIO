import streamlit as st

# Impostazioni della pagina (titolo nella scheda del browser e icona)
st.set_page_config(page_title="Il mio armadio", page_icon="👗")

st.title("👗 Il mio armadio")
st.write("Ciao! Se vedi questa pagina, la Fase 0 è completata.")

# Una piccola prova di interattività
nome = st.text_input("Come ti chiami?")
if nome:
    st.success(f"Benvenuta, {nome}! Presto qui ci saranno i tuoi vestiti.")
